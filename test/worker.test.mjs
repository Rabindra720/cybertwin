import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { getEventContext } from '../worker/index.mjs';
import { getTask, isCorrectAnswer, normalizeAnswer } from '../worker/scoring.mjs';

const correctSolutions = [
  { levelId: 'sensor', taskId: 'sensor-outlier', answer: 'S-19' },
  { levelId: 'sensor', taskId: 'trusted-pair', answer: 'S-17, S-18' },
  { levelId: 'access', taskId: 'account-id', answer: 'maint-service-04' },
  { levelId: 'access', taskId: 'session-id', answer: 'SESSION-A7' },
  { levelId: 'update', taskId: 'hold-command', answer: 'hold' },
  { levelId: 'update', taskId: 'live-version', answer: '4.8.2' },
  { levelId: 'update', taskId: 'fingerprint-differences', answer: '8' },
  {
    levelId: 'update',
    taskId: 'release-decision',
    answer: 'HOLD, PRESERVE, RETRIEVE, VERIFY, TEST, CONFIRM ROLLBACK, APPROVE'
  }
];

class FakeD1 {
  constructor() {
    this.runs = [];
    this.submissions = [];
  }

  prepare(query) {
    const database = this;
    return {
      values: [],
      bind(...values) {
        this.values = values;
        return this;
      },
      async first() {
        if (query.includes('FROM game_runs WHERE event_id = ? AND team_name = ?')) {
          const [eventId, teamName] = this.values;
          const run = database.runs.find((item) => item.eventId === eventId
            && item.teamName.toLowerCase() === teamName.toLowerCase());
          return run ? database.asRun(run) : null;
        }
        if (query.includes('FROM game_runs WHERE run_id = ? LIMIT 1')) {
          const [runId] = this.values;
          const run = database.runs.find((item) => item.runId === runId);
          return run ? database.asRun(run) : null;
        }
        if (query.includes('FROM submissions WHERE event_id = ? AND team_name = ?')) {
          const [eventId, teamName] = this.values;
          return database.submissions.some((item) => item.eventId === eventId
            && item.teamName.toLowerCase() === teamName.toLowerCase())
            ? { found: 1 }
            : null;
        }
        return null;
      },
      async run() {
        if (query.startsWith('INSERT INTO game_runs')) {
          const [runId, eventId, teamName, startedAt, submissionEvent, runEvent, maxTeams] = this.values;
          const duplicate = database.runs.some((item) => item.eventId === eventId
            && item.teamName.toLowerCase() === teamName.toLowerCase());
          const activeRuns = database.runs.filter((item) => item.eventId === runEvent && !item.completedAt).length;
          const submissions = database.submissions.filter((item) => item.eventId === submissionEvent).length;
          if (duplicate || submissions + activeRuns >= maxTeams) return { meta: { changes: 0 } };
          database.runs.push({
            runId,
            eventId,
            teamName,
            levelIndex: 0,
            taskIndex: 0,
            wrongAnswers: 0,
            hintUsed: 0,
            hintStage: 0,
            sensorWrongAnswers: 0,
            accessWrongAnswers: 0,
            updateWrongAnswers: 0,
            sensorHintUses: 0,
            accessHintUses: 0,
            updateHintUses: 0,
            startedAt,
            completedAt: null
          });
          return { meta: { changes: 1 } };
        }

        if (query.includes('SET wrong_answers = wrong_answers + 1')) {
          const [runId, levelIndex, taskIndex] = this.values;
          const run = database.runs.find((item) => item.runId === runId
            && item.levelIndex === levelIndex && item.taskIndex === taskIndex && !item.completedAt);
          if (!run) return { meta: { changes: 0 } };
          run.wrongAnswers += 1;
          if (query.includes('sensor_wrong_answers = sensor_wrong_answers + 1')) run.sensorWrongAnswers += 1;
          if (query.includes('access_wrong_answers = access_wrong_answers + 1')) run.accessWrongAnswers += 1;
          if (query.includes('update_wrong_answers = update_wrong_answers + 1')) run.updateWrongAnswers += 1;
          return { meta: { changes: 1 } };
        }

        if (query.includes('SET hint_used = 1, hint_stage = ?')) {
          const [hintStage, runId, levelIndex, taskIndex, previousHintStage] = this.values;
          const run = database.runs.find((item) => item.runId === runId
            && item.levelIndex === levelIndex && item.taskIndex === taskIndex
            && item.hintStage === previousHintStage && !item.completedAt);
          if (!run) return { meta: { changes: 0 } };
          run.hintUsed = 1;
          run.hintStage = hintStage;
          if (query.includes('sensor_hint_uses =')) run.sensorHintUses += 1;
          if (query.includes('access_hint_uses =')) run.accessHintUses += 1;
          if (query.includes('update_hint_uses =')) run.updateHintUses += 1;
          return { meta: { changes: 1 } };
        }

        if (query.includes('SET level_index = ?, task_index = ?')) {
          const [nextLevel, nextTask, runId, levelIndex, taskIndex] = this.values;
          const run = database.runs.find((item) => item.runId === runId
            && item.levelIndex === levelIndex && item.taskIndex === taskIndex && !item.completedAt);
          if (!run) return { meta: { changes: 0 } };
          run.levelIndex = nextLevel;
          run.taskIndex = nextTask;
          run.hintUsed = 0;
          run.hintStage = 0;
          return { meta: { changes: 1 } };
        }

        if (query.startsWith('INSERT INTO submissions')) {
          const [
            eventId, teamName, score, sensor, access, update, elapsedSeconds, penaltySeconds,
            finalTimeSeconds, wrongAnswers, hintUses, countEvent, maxTeams
          ] = this.values;
          const duplicate = database.submissions.some((item) => item.eventId === eventId
            && item.teamName.toLowerCase() === teamName.toLowerCase());
          const full = database.submissions.filter((item) => item.eventId === countEvent).length >= maxTeams;
          if (duplicate || full) return { meta: { changes: 0 } };
          database.submissions.push({
            eventId, teamName, score, sensor, access, update, elapsedSeconds, penaltySeconds, finalTimeSeconds, wrongAnswers, hintUses,
            submittedAt: new Date().toISOString()
          });
          return { meta: { changes: 1 } };
        }

        if (query.includes('SET completed_at = ?')) {
          const [completedAt, runId] = this.values;
          const run = database.runs.find((item) => item.runId === runId && !item.completedAt);
          if (!run) return { meta: { changes: 0 } };
          run.completedAt = completedAt;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      },
      async all() {
        const [eventId] = this.values;
        return {
          results: database.submissions
            .filter((item) => item.eventId === eventId)
            .sort((a, b) => b.score - a.score || a.finalTimeSeconds - b.finalTimeSeconds)
            .map((item) => ({
              teamName: item.teamName,
              score: item.score,
              elapsedSeconds: item.elapsedSeconds,
              penaltySeconds: item.penaltySeconds,
              finalTimeSeconds: item.finalTimeSeconds,
              wrongAnswers: item.wrongAnswers,
              hintUses: item.hintUses,
              submittedAt: item.submittedAt
            }))
        };
      }
    };
  }

  asRun(run) {
    return {
      runId: run.runId,
      eventId: run.eventId,
      teamName: run.teamName,
      levelIndex: run.levelIndex,
      taskIndex: run.taskIndex,
      wrongAnswers: run.wrongAnswers,
      hintUsed: run.hintUsed,
      hintStage: run.hintStage,
      sensorWrongAnswers: run.sensorWrongAnswers,
      accessWrongAnswers: run.accessWrongAnswers,
      updateWrongAnswers: run.updateWrongAnswers,
      sensorHintUses: run.sensorHintUses,
      accessHintUses: run.accessHintUses,
      updateHintUses: run.updateHintUses,
      startedAt: run.startedAt,
      completedAt: run.completedAt
    };
  }
}

function request(path, method = 'GET', body) {
  return new Request(`https://scores.example${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function postAnswer(runId, solution, env) {
  return worker.fetch(request(`/api/runs/${runId}/answer`, 'POST', solution), env);
}

test('answer checking ignores punctuation and accepts the intended investigation solutions', () => {
  const task = getTask(0, 0);
  assert.equal(normalizeAnswer(' s-19 '), 'S19');
  assert.equal(isCorrectAnswer(task, 's19'), true);
  assert.equal(isCorrectAnswer(task, 'S-18'), false);
  assert.equal(isCorrectAnswer(null, 'S-19'), false);
});

test('release decision requires the safe ordered response', () => {
  const task = getTask(2, 3);
  assert.equal(isCorrectAnswer(task, 'HOLD, PRESERVE, RETRIEVE, VERIFY, TEST, CONFIRM ROLLBACK, APPROVE'), true);
  assert.equal(isCorrectAnswer(task, 'APPROVE, HOLD, PRESERVE, RETRIEVE, VERIFY, TEST, CONFIRM ROLLBACK'), false);
});

test('daily event IDs switch at midnight in the configured time zone', () => {
  const env = { EVENT_ID: 'demo-event', EVENT_TIME_ZONE: 'Europe/Helsinki' };
  const beforeMidnight = getEventContext(env, new Date('2026-12-05T21:59:59Z'));
  const afterMidnight = getEventContext(env, new Date('2026-12-05T22:00:00Z'));

  assert.equal(beforeMidnight.eventId, 'demo-event-2026-12-05');
  assert.equal(afterMidnight.eventId, 'demo-event-2026-12-06');
  assert.equal(afterMidnight.timeZone, 'Europe/Helsinki');
});

test('wrong answers add server-side time, completed levels save, and leaderboard shows adjusted time', async () => {
  const env = { DB: new FakeD1(), EVENT_ID: 'demo-event' };

  const started = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Signal Squad' }), env);
  assert.equal(started.status, 201);
  const run = await started.json();

  const wrong = await postAnswer(run.runId, {
    levelId: 'sensor', taskId: 'sensor-outlier', answer: 'S-17'
  }, env);
  const wrongBody = await wrong.json();
  assert.equal(wrongBody.correct, false);
  assert.equal(wrongBody.penaltySeconds, 20);
  assert.equal(wrongBody.pointsLost, 10);
  assert.equal(wrongBody.wrongAnswers, 1);

  const resumed = await worker.fetch(request('/api/runs', 'POST', { teamName: 'signal squad' }), env);
  const resumedRun = await resumed.json();
  assert.equal(resumedRun.runId, run.runId);
  assert.equal(resumedRun.wrongAnswers, 1);
  assert.equal(resumedRun.levelMistakes[0], 1);
  assert.equal(resumedRun.hintPenaltySeconds, 30);

  for (const solution of correctSolutions) {
    const response = await postAnswer(run.runId, solution, env);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).correct, true);
  }

  const complete = await worker.fetch(request(`/api/runs/${run.runId}/complete`, 'POST', {}), env);
  assert.equal(complete.status, 201);
  const result = await complete.json();
  assert.equal(result.score.total, 390);
  assert.equal(result.score.sensor, 90);
  assert.equal(result.score.update, 200);
  assert.equal(result.score.penaltySeconds, 20);
  assert.equal(result.score.wrongAnswers, 1);
  assert.equal(result.score.finalTimeSeconds, result.score.elapsedSeconds + 20);
  assert.deepEqual(result.score.levels.map((level) => level.score), [90, 100, 200]);

  const board = await worker.fetch(request('/api/leaderboard'), env);
  const teams = (await board.json()).teams;
  assert.equal(teams[0].teamName, 'Signal Squad');
  assert.equal(teams[0].finalTimeSeconds, result.score.finalTimeSeconds);
});

test('an earlier-day run stays on its start-day leaderboard when it is completed later', async () => {
  const env = {
    DB: new FakeD1(),
    EVENT_ID: 'demo-event',
    EVENT_TIME_ZONE: 'Europe/Helsinki'
  };
  const started = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Overnight Team' }), env);
  const run = await started.json();
  const previousDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const startDayEventId = getEventContext(env, previousDate).eventId;
  env.DB.runs[0].eventId = startDayEventId;

  for (const solution of correctSolutions) {
    const response = await postAnswer(run.runId, solution, env);
    assert.equal(response.status, 200);
  }
  const complete = await worker.fetch(request(`/api/runs/${run.runId}/complete`, 'POST', {}), env);
  assert.equal(complete.status, 201);
  assert.equal((await complete.json()).score.total, 400);
  assert.equal(env.DB.submissions[0].eventId, startDayEventId);

  const board = await worker.fetch(request('/api/leaderboard'), env);
  const boardBody = await board.json();
  assert.notEqual(boardBody.eventDay, startDayEventId.slice(-10));
  assert.deepEqual(boardBody.teams, []);
});

test('hints are charged once per task, persist on resume, and reduce score and adjusted time', async () => {
  const env = { DB: new FakeD1(), EVENT_ID: 'demo-event' };
  const started = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Hint Team' }), env);
  const run = await started.json();

  const hintRequest = {
    levelId: 'sensor',
    taskId: 'sensor-outlier'
  };
  const firstHint = await worker.fetch(
    request(`/api/runs/${run.runId}/hint`, 'POST', hintRequest),
    env
  );
  const firstHintBody = await firstHint.json();
  assert.equal(firstHintBody.pointsLost, 15);
  assert.equal(firstHintBody.penaltySeconds, 30);
  assert.equal(firstHintBody.levelScore, 85);

  const repeatedHint = await worker.fetch(
    request(`/api/runs/${run.runId}/hint`, 'POST', hintRequest),
    env
  );
  const repeatedHintBody = await repeatedHint.json();
  assert.equal(repeatedHintBody.alreadyUsed, true);
  assert.equal(repeatedHintBody.pointsLost, 0);
  assert.equal(repeatedHintBody.penaltySeconds, 0);

  const resumed = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Hint Team' }), env);
  const resumedBody = await resumed.json();
  assert.equal(resumedBody.hintUsed, true);
  assert.equal(resumedBody.levelHints[0], 1);

  for (const solution of correctSolutions) {
    const response = await postAnswer(run.runId, solution, env);
    assert.equal(response.status, 200);
  }
  const complete = await worker.fetch(request(`/api/runs/${run.runId}/complete`, 'POST', {}), env);
  const result = await complete.json();
  assert.equal(result.score.total, 385);
  assert.equal(result.score.sensor, 85);
  assert.equal(result.score.hintUses, 1);
  assert.equal(result.score.penaltySeconds, 30);

  const board = await worker.fetch(request('/api/leaderboard'), env);
  assert.equal((await board.json()).teams[0].hintUses, 1);
});

test('the final decision task reveals two separately charged hints and remembers the stage', async () => {
  const env = { DB: new FakeD1(), EVENT_ID: 'demo-event' };
  const started = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Decision Team' }), env);
  const run = await started.json();

  for (const solution of correctSolutions.slice(0, -1)) {
    const response = await postAnswer(run.runId, solution, env);
    assert.equal(response.status, 200);
  }

  const hintRequest = { levelId: 'update', taskId: 'release-decision' };
  const firstHintResponse = await worker.fetch(
    request(`/api/runs/${run.runId}/hint`, 'POST', hintRequest),
    env
  );
  const firstHint = await firstHintResponse.json();
  assert.equal(firstHint.hintStage, 1);
  assert.equal(firstHint.pointsLost, 15);
  assert.equal(firstHint.canRevealAnotherHint, true);

  const resumed = await worker.fetch(
    request('/api/runs', 'POST', { teamName: 'Decision Team' }),
    env
  );
  assert.equal((await resumed.json()).hintStage, 1);

  const secondHintResponse = await worker.fetch(
    request(`/api/runs/${run.runId}/hint`, 'POST', hintRequest),
    env
  );
  const secondHint = await secondHintResponse.json();
  assert.equal(secondHint.hintStage, 2);
  assert.equal(secondHint.pointsLost, 15);
  assert.equal(secondHint.canRevealAnotherHint, false);

  const repeatedHintResponse = await worker.fetch(
    request(`/api/runs/${run.runId}/hint`, 'POST', hintRequest),
    env
  );
  const repeatedHint = await repeatedHintResponse.json();
  assert.equal(repeatedHint.alreadyUsed, true);
  assert.equal(repeatedHint.pointsLost, 0);

  const finalAnswer = await postAnswer(run.runId, correctSolutions.at(-1), env);
  assert.equal(finalAnswer.status, 200);
  const complete = await worker.fetch(
    request(`/api/runs/${run.runId}/complete`, 'POST', {}),
    env
  );
  const result = await complete.json();
  assert.equal(result.score.total, 370);
  assert.equal(result.score.hintUses, 2);
  assert.equal(result.score.penaltySeconds, 60);
});

test('runs cannot skip investigation tasks or submit before all levels are solved', async () => {
  const env = { DB: new FakeD1(), EVENT_ID: 'demo-event' };
  const started = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Puzzle Team' }), env);
  const run = await started.json();

  const skipped = await worker.fetch(request(`/api/runs/${run.runId}/answer`, 'POST', {
    levelId: 'sensor',
    taskId: 'trusted-pair',
    answer: 'S-17, S-18'
  }), env);
  assert.equal(skipped.status, 409);

  const incomplete = await worker.fetch(request(`/api/runs/${run.runId}/complete`, 'POST', {}), env);
  assert.equal(incomplete.status, 400);
});

test('starting again resumes a run and the event is limited to 15 teams', async () => {
  const env = { DB: new FakeD1(), EVENT_ID: 'demo-event' };
  const first = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Resume Team' }), env);
  const firstBody = await first.json();
  const resumed = await worker.fetch(request('/api/runs', 'POST', { teamName: 'resume team' }), env);
  const resumedBody = await resumed.json();
  assert.equal(resumedBody.runId, firstBody.runId);
  assert.equal(resumedBody.resumed, true);

  for (let index = 1; index < 15; index += 1) {
    const response = await worker.fetch(request('/api/runs', 'POST', { teamName: `Team ${index}` }), env);
    assert.equal(response.status, 201);
  }
  const full = await worker.fetch(request('/api/runs', 'POST', { teamName: 'Team Sixteen' }), env);
  assert.equal(full.status, 409);
});
