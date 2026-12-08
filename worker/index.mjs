import {
  LEVELS,
  LEVEL_HINT_COLUMNS,
  LEVEL_HINT_PROPERTIES,
  LEVEL_MISTAKE_COLUMNS,
  MAX_TEAMS,
  HINT_PENALTY_SECONDS,
  HINT_POINT_PENALTY,
  WRONG_ANSWER_POINT_PENALTY,
  WRONG_ANSWER_PENALTY_SECONDS,
  getTask,
  isCorrectAnswer,
  levelScore,
  validateTeamName
} from './scoring.mjs';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_LEADERBOARD_ROWS = 100;
const LEVEL_MISTAKE_PROPERTIES = ['sensorWrongAnswers', 'accessWrongAnswers', 'updateWrongAnswers'];

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8' }
  });
}

function corsHeaders(origin) {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'Origin'
  };
}

function apiOrigin(request, env) {
  const requestOrigin = request.headers.get('Origin');
  const allowedOrigin = env.ALLOWED_ORIGIN || '*';
  if (allowedOrigin !== '*' && requestOrigin !== allowedOrigin) return null;
  return allowedOrigin === '*' ? '*' : allowedOrigin;
}

async function parseJson(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return { error: 'Content-Type must be application/json.', status: 415 };
  }
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) {
    return { error: 'Request is too large.', status: 413 };
  }

  let rawBody;
  try {
    rawBody = await request.text();
  } catch {
    return { error: 'Could not read the request body.', status: 400 };
  }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return { error: 'Request is too large.', status: 413 };
  }
  try {
    return { value: JSON.parse(rawBody) };
  } catch {
    return { error: 'Request body must be valid JSON.', status: 400 };
  }
}

export function getEventContext(env, date = new Date()) {
  const timeZone = env.EVENT_TIME_ZONE || 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  const day = `${value('year')}-${value('month')}-${value('day')}`;
  const baseEventId = env.EVENT_ID || 'digital-twin-challenge';
  return { eventId: `${baseEventId}-${day}`, day, timeZone };
}

async function readRun(env, runId) {
  return env.DB.prepare(
    `SELECT run_id AS runId, event_id AS eventId, team_name AS teamName, level_index AS levelIndex,
            task_index AS taskIndex, wrong_answers AS wrongAnswers,
            hint_used AS hintUsed,
            hint_stage AS hintStage,
            sensor_wrong_answers AS sensorWrongAnswers,
            access_wrong_answers AS accessWrongAnswers,
            update_wrong_answers AS updateWrongAnswers,
            sensor_hint_uses AS sensorHintUses,
            access_hint_uses AS accessHintUses,
            update_hint_uses AS updateHintUses,
            started_at AS startedAt, completed_at AS completedAt
     FROM game_runs WHERE run_id = ? LIMIT 1`
  ).bind(runId).first();
}

async function startRun(request, env, headers) {
  if (!env.DB) return jsonResponse({ error: 'The submissions database is not configured.' }, 503, headers);
  const parsed = await parseJson(request);
  if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status, headers);

  const teamName = validateTeamName(parsed.value && parsed.value.teamName);
  if (!teamName) {
    return jsonResponse({
      error: 'Use a 2-20 character nickname with letters, numbers, spaces, hyphens, or underscores.'
    }, 400, headers);
  }

  const eventContext = getEventContext(env);
  const eventId = eventContext.eventId;
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  try {
    const existingRun = await env.DB.prepare(
      `SELECT run_id AS runId, team_name AS teamName, level_index AS levelIndex,
              task_index AS taskIndex, wrong_answers AS wrongAnswers,
              hint_used AS hintUsed,
              hint_stage AS hintStage,
              sensor_wrong_answers AS sensorWrongAnswers,
              access_wrong_answers AS accessWrongAnswers,
              update_wrong_answers AS updateWrongAnswers,
              sensor_hint_uses AS sensorHintUses,
              access_hint_uses AS accessHintUses,
              update_hint_uses AS updateHintUses,
              started_at AS startedAt, completed_at AS completedAt
       FROM game_runs WHERE event_id = ? AND team_name = ? LIMIT 1`
    ).bind(eventId, teamName).first();
    if (existingRun) {
      if (existingRun.completedAt) {
        return jsonResponse({ error: 'That team nickname has already submitted for this event.' }, 409, headers);
      }
      return jsonResponse({
        runId: existingRun.runId,
        teamName: existingRun.teamName,
        levelIndex: existingRun.levelIndex,
        taskIndex: existingRun.taskIndex,
        wrongAnswers: existingRun.wrongAnswers,
        hintUsed: Boolean(existingRun.hintUsed),
        hintStage: existingRun.hintStage,
        levelMistakes: [
          existingRun.sensorWrongAnswers,
          existingRun.accessWrongAnswers,
          existingRun.updateWrongAnswers
        ],
        levelHints: [
          existingRun.sensorHintUses,
          existingRun.accessHintUses,
          existingRun.updateHintUses
        ],
        startedAt: existingRun.startedAt,
        eventDay: eventContext.day,
        eventTimeZone: eventContext.timeZone,
        wrongAnswerPenaltySeconds: WRONG_ANSWER_PENALTY_SECONDS,
        hintPenaltySeconds: HINT_PENALTY_SECONDS,
        resumed: true
      }, 200, headers);
    }

    const existingSubmission = await env.DB.prepare(
      'SELECT 1 AS found FROM submissions WHERE event_id = ? AND team_name = ? LIMIT 1'
    ).bind(eventId, teamName).first();
    if (existingSubmission) {
      return jsonResponse({ error: 'That team nickname has already submitted for this event.' }, 409, headers);
    }

    const inserted = await env.DB.prepare(
      `INSERT INTO game_runs (run_id, event_id, team_name, started_at)
       SELECT ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM submissions WHERE event_id = ?)
           + (SELECT COUNT(*) FROM game_runs WHERE event_id = ? AND completed_at IS NULL) < ?
       ON CONFLICT(event_id, team_name) DO NOTHING`
    ).bind(runId, eventId, teamName, startedAt, eventId, eventId, MAX_TEAMS).run();

    if (!inserted.meta || inserted.meta.changes !== 1) {
      return jsonResponse({ error: `This event has reached its ${MAX_TEAMS}-team limit.` }, 409, headers);
    }
  } catch (error) {
    console.error('Unable to start simulation run:', error);
    return jsonResponse({ error: 'Could not start the simulation. Please try again.' }, 500, headers);
  }

  return jsonResponse({
    runId,
    teamName,
    levelIndex: 0,
    taskIndex: 0,
    wrongAnswers: 0,
    hintUsed: false,
    hintStage: 0,
    levelMistakes: [0, 0, 0],
    levelHints: [0, 0, 0],
    startedAt,
    eventDay: eventContext.day,
    eventTimeZone: eventContext.timeZone,
    wrongAnswerPenaltySeconds: WRONG_ANSWER_PENALTY_SECONDS,
    hintPenaltySeconds: HINT_PENALTY_SECONDS
  }, 201, headers);
}

async function revealHint(env, runId, payload, headers) {
  if (!env.DB) return jsonResponse({ error: 'The submissions database is not configured.' }, 503, headers);
  if (!payload || typeof payload.levelId !== 'string' || typeof payload.taskId !== 'string') {
    return jsonResponse({ error: 'Provide the current investigation task.' }, 400, headers);
  }

  try {
    let run = await readRun(env, runId);
    if (!run) return jsonResponse({ error: 'Simulation run not found.' }, 404, headers);
    if (run.completedAt || run.levelIndex >= LEVELS.length) {
      return jsonResponse({ error: 'This simulation run is already complete.' }, 409, headers);
    }

    const level = LEVELS[run.levelIndex];
    const task = getTask(run.levelIndex, run.taskIndex);
    if (payload.levelId !== level.id || !task || payload.taskId !== task.id) {
      return jsonResponse({ error: 'That is not the current investigation task.' }, 409, headers);
    }

    const hintProperty = LEVEL_HINT_PROPERTIES[run.levelIndex];
    const hints = task.secondHint ? [task.hint, task.secondHint] : [task.hint];
    let hintStage = run.hintStage;
    let alreadyUsed = hintStage >= hints.length;
    if (!alreadyUsed) {
      const hintColumn = LEVEL_HINT_COLUMNS[run.levelIndex];
      const nextHintStage = hintStage + 1;
      const updated = await env.DB.prepare(
        `UPDATE game_runs
         SET hint_used = 1, hint_stage = ?, ${hintColumn} = ${hintColumn} + 1
         WHERE run_id = ? AND level_index = ? AND task_index = ?
           AND hint_stage = ? AND completed_at IS NULL`
      ).bind(nextHintStage, runId, run.levelIndex, run.taskIndex, hintStage).run();
      if (updated.meta && updated.meta.changes === 1) {
        run[hintProperty] += 1;
        hintStage = nextHintStage;
        run.hintUsed = 1;
      } else {
        run = await readRun(env, runId);
        if (!run || run.levelIndex !== LEVELS.indexOf(level) || run.taskIndex !== level.tasks.indexOf(task)) {
          return jsonResponse({ error: 'The run changed while revealing the hint. Refresh the challenge.' }, 409, headers);
        }
        hintStage = run.hintStage;
        alreadyUsed = true;
        if (hintStage === 0) {
          return jsonResponse({ error: 'Could not record hint use. Please try again.' }, 409, headers);
        }
      }
    }

    const hintUses = run[hintProperty];
    const totalHintUses = LEVEL_HINT_PROPERTIES.reduce((total, property) => total + run[property], 0);
    return jsonResponse({
      hint: hints[Math.max(0, Math.min(hintStage, hints.length) - 1)],
      alreadyUsed,
      hintUsed: true,
      hintStage,
      canRevealAnotherHint: hintStage < hints.length,
      hintUses,
      totalHintUses,
      wrongAnswers: run.wrongAnswers,
      levelWrongAnswers: run[LEVEL_MISTAKE_PROPERTIES[run.levelIndex]],
      levelScore: levelScore(
        run.levelIndex,
        run[LEVEL_MISTAKE_PROPERTIES[run.levelIndex]],
        hintUses
      ),
      pointsLost: alreadyUsed ? 0 : HINT_POINT_PENALTY,
      penaltySeconds: alreadyUsed ? 0 : HINT_PENALTY_SECONDS
    }, 200, headers);
  } catch (error) {
    console.error('Unable to reveal investigation hint:', error);
    return jsonResponse({ error: 'Could not reveal the hint. Please try again.' }, 500, headers);
  }
}

async function submitAnswer(request, env, runId, headers) {
  if (!env.DB) return jsonResponse({ error: 'The submissions database is not configured.' }, 503, headers);
  const parsed = await parseJson(request);
  if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status, headers);
  const payload = parsed.value;
  if (!payload || typeof payload.levelId !== 'string' || typeof payload.taskId !== 'string'
    || typeof payload.answer !== 'string' || payload.answer.length > 100) {
    return jsonResponse({ error: 'Provide the current task and an answer of at most 100 characters.' }, 400, headers);
  }

  try {
    const run = await readRun(env, runId);
    if (!run) return jsonResponse({ error: 'Simulation run not found.' }, 404, headers);
    if (run.completedAt || run.levelIndex >= LEVELS.length) {
      return jsonResponse({ error: 'This simulation run is already complete.' }, 409, headers);
    }

    const level = LEVELS[run.levelIndex];
    const task = getTask(run.levelIndex, run.taskIndex);
    if (payload.levelId !== level.id || !task || payload.taskId !== task.id) {
      return jsonResponse({ error: 'That is not the current investigation task.' }, 409, headers);
    }

    if (!isCorrectAnswer(task, payload.answer)) {
      const mistakeColumn = LEVEL_MISTAKE_COLUMNS[run.levelIndex];
      const updated = await env.DB.prepare(
        `UPDATE game_runs
         SET wrong_answers = wrong_answers + 1, ${mistakeColumn} = ${mistakeColumn} + 1
         WHERE run_id = ? AND level_index = ? AND task_index = ? AND completed_at IS NULL`
      ).bind(runId, run.levelIndex, run.taskIndex).run();
      if (!updated.meta || updated.meta.changes !== 1) {
        return jsonResponse({ error: 'The run changed while checking this answer. Refresh the challenge.' }, 409, headers);
      }
      return jsonResponse({
        correct: false,
        wrongAnswers: run.wrongAnswers + 1,
        levelWrongAnswers: run[LEVEL_MISTAKE_PROPERTIES[run.levelIndex]] + 1,
        pointsLost: WRONG_ANSWER_POINT_PENALTY,
        levelScore: levelScore(
        run.levelIndex,
        run[LEVEL_MISTAKE_PROPERTIES[run.levelIndex]] + 1,
        run[LEVEL_HINT_PROPERTIES[run.levelIndex]]
        ),
        penaltySeconds: WRONG_ANSWER_PENALTY_SECONDS,
        hintUsed: Boolean(run.hintUsed),
        message: 'Not correct yet. Recheck the evidence and try again.'
      }, 200, headers);
    }

    let nextLevelIndex = run.levelIndex;
    let nextTaskIndex = run.taskIndex + 1;
    const levelComplete = nextTaskIndex === level.tasks.length;
    if (levelComplete) {
      nextLevelIndex += 1;
      nextTaskIndex = 0;
    }

    const updated = await env.DB.prepare(
      `UPDATE game_runs SET level_index = ?, task_index = ?, hint_used = 0, hint_stage = 0
       WHERE run_id = ? AND level_index = ? AND task_index = ? AND completed_at IS NULL`
    ).bind(nextLevelIndex, nextTaskIndex, runId, run.levelIndex, run.taskIndex).run();
    if (!updated.meta || updated.meta.changes !== 1) {
      return jsonResponse({ error: 'The run changed while checking this answer. Refresh the challenge.' }, 409, headers);
    }

    return jsonResponse({
      correct: true,
      wrongAnswers: run.wrongAnswers,
      levelComplete,
      runComplete: nextLevelIndex === LEVELS.length,
      levelWrongAnswers: run[LEVEL_MISTAKE_PROPERTIES[run.levelIndex]],
      levelHintUses: run[LEVEL_HINT_PROPERTIES[run.levelIndex]],
      hintUsed: false,
      levelScore: levelScore(
        run.levelIndex,
        run[LEVEL_MISTAKE_PROPERTIES[run.levelIndex]],
        run[LEVEL_HINT_PROPERTIES[run.levelIndex]]
      ),
      message: task.message
    }, 200, headers);
  } catch (error) {
    console.error('Unable to validate investigation answer:', error);
    return jsonResponse({ error: 'Could not check the answer. Please try again.' }, 500, headers);
  }
}

async function completeRun(env, runId, headers) {
  if (!env.DB) return jsonResponse({ error: 'The submissions database is not configured.' }, 503, headers);
  try {
    const run = await readRun(env, runId);
    if (!run) return jsonResponse({ error: 'Simulation run not found.' }, 404, headers);
    if (run.completedAt) return jsonResponse({ error: 'This simulation run is already submitted.' }, 409, headers);
    if (run.levelIndex !== LEVELS.length) {
      return jsonResponse({ error: 'Solve every investigation before submitting your result.' }, 400, headers);
    }

    const { eventId } = run;
    const startedMilliseconds = Date.parse(run.startedAt);
    if (!Number.isFinite(startedMilliseconds)) {
      console.error('Simulation run has an invalid start time:', runId);
      return jsonResponse({ error: 'Could not calculate the run time.' }, 500, headers);
    }
    const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startedMilliseconds) / 1000));
    const totalHintUses = LEVEL_HINT_PROPERTIES.reduce((total, property) => total + run[property], 0);
    const penaltySeconds = run.wrongAnswers * WRONG_ANSWER_PENALTY_SECONDS
      + totalHintUses * HINT_PENALTY_SECONDS;
    const finalTimeSeconds = elapsedSeconds + penaltySeconds;
    const levelScores = LEVELS.map((level, index) => levelScore(
      index,
      run[LEVEL_MISTAKE_PROPERTIES[index]],
      run[LEVEL_HINT_PROPERTIES[index]]
    ));
    const totalScore = levelScores.reduce((total, score) => total + score, 0);
    const inserted = await env.DB.prepare(
      `INSERT INTO submissions
        (event_id, team_name, diagnosis_points, action_points, safety_points, reasoning_points,
         total_score, sensor_points, access_points, update_points, elapsed_seconds,
         penalty_seconds, final_time_seconds, wrong_answers, hint_uses)
       SELECT ?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM submissions WHERE event_id = ?) < ?
       ON CONFLICT(event_id, team_name) DO NOTHING`
    ).bind(
      eventId,
      run.teamName,
      totalScore,
      levelScores[0],
      levelScores[1],
      levelScores[2],
      elapsedSeconds,
      penaltySeconds,
      finalTimeSeconds,
      run.wrongAnswers,
      totalHintUses,
      eventId,
      MAX_TEAMS
    ).run();

    if (!inserted.meta || inserted.meta.changes !== 1) {
      const existing = await env.DB.prepare(
        'SELECT 1 AS found FROM submissions WHERE event_id = ? AND team_name = ? LIMIT 1'
      ).bind(eventId, run.teamName).first();
      const message = existing
        ? 'This team has already submitted its result.'
        : `This event has reached its ${MAX_TEAMS}-team limit.`;
      return jsonResponse({ error: message }, 409, headers);
    }

    const completedAt = new Date().toISOString();
    const updated = await env.DB.prepare(
      'UPDATE game_runs SET completed_at = ? WHERE run_id = ? AND completed_at IS NULL'
    ).bind(completedAt, runId).run();
    if (!updated.meta || updated.meta.changes !== 1) {
      console.error('Saved score but could not mark simulation run complete:', runId);
      return jsonResponse({ error: 'Your score was saved, but the run status could not be updated.' }, 500, headers);
    }

    return jsonResponse({
      teamName: run.teamName,
      score: {
        sensor: levelScores[0],
        access: levelScores[1],
        update: levelScores[2],
        total: totalScore,
        levels: LEVELS.map((level, index) => ({
          id: level.id,
          title: level.title,
          score: levelScores[index]
        })),
        elapsedSeconds,
        penaltySeconds,
        finalTimeSeconds,
        wrongAnswers: run.wrongAnswers,
        hintUses: totalHintUses
      }
    }, 201, headers);
  } catch (error) {
    console.error('Unable to save completed simulation:', error);
    return jsonResponse({ error: 'Could not save your score. Please try again.' }, 500, headers);
  }
}

async function leaderboard(env, headers) {
  if (!env.DB) return jsonResponse({ error: 'The submissions database is not configured.' }, 503, headers);
  const eventContext = getEventContext(env);
  try {
    const rows = await env.DB.prepare(
      `SELECT team_name AS teamName, total_score AS score,
              elapsed_seconds AS elapsedSeconds, penalty_seconds AS penaltySeconds,
              final_time_seconds AS finalTimeSeconds, wrong_answers AS wrongAnswers,
              hint_uses AS hintUses,
              submitted_at AS submittedAt
       FROM submissions
       WHERE event_id = ?
       ORDER BY total_score DESC, final_time_seconds ASC, submitted_at ASC, team_name COLLATE NOCASE ASC
       LIMIT ?`
    ).bind(eventContext.eventId, MAX_LEADERBOARD_ROWS).all();
    return jsonResponse({
      teams: rows.results || [],
      eventDay: eventContext.day,
      eventTimeZone: eventContext.timeZone
    }, 200, headers);
  } catch (error) {
    console.error('Unable to load leaderboard:', error);
    return jsonResponse({ error: 'Could not load the leaderboard. Please try again.' }, 500, headers);
  }
}

export default {
  async fetch(request, env) {
    const origin = apiOrigin(request, env);
    if (origin === null) return new Response('Origin not allowed.', { status: 403 });
    const headers = corsHeaders(origin);
    const url = new URL(request.url);
    const path = url.pathname.split('/').filter(Boolean);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (path.length === 2 && path[0] === 'api' && path[1] === 'health' && request.method === 'GET') {
      const eventContext = getEventContext(env);
      return jsonResponse({
        status: 'ok',
        databaseConfigured: Boolean(env.DB),
        eventDay: eventContext.day,
        eventTimeZone: eventContext.timeZone,
        wrongAnswerPenaltySeconds: WRONG_ANSWER_PENALTY_SECONDS,
        hintPenaltySeconds: HINT_PENALTY_SECONDS
      }, 200, headers);
    }
    if (path.length === 2 && path[0] === 'api' && path[1] === 'runs' && request.method === 'POST') {
      return startRun(request, env, headers);
    }
    if (path.length === 4 && path[0] === 'api' && path[1] === 'runs' && path[3] === 'hint'
      && request.method === 'POST') {
      const parsed = await parseJson(request);
      if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status, headers);
      return revealHint(env, path[2], parsed.value, headers);
    }
    if (path.length === 4 && path[0] === 'api' && path[1] === 'runs' && path[3] === 'answer'
      && request.method === 'POST') {
      return submitAnswer(request, env, path[2], headers);
    }
    if (path.length === 4 && path[0] === 'api' && path[1] === 'runs' && path[3] === 'complete'
      && request.method === 'POST') {
      return completeRun(env, path[2], headers);
    }
    if (path.length === 2 && path[0] === 'api' && path[1] === 'leaderboard' && request.method === 'GET') {
      return leaderboard(env, headers);
    }
    return jsonResponse({ error: 'Not found.' }, 404, headers);
  }
};
