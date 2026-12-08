'use strict';

const root = document.getElementById('app');
const scenarios = window.TWINGUARD_SCENARIOS;
const config = window.TWINGUARD_CONFIG || {};
const apiBaseUrl = String(config.apiBaseUrl || '').replace(/\/+$/, '');
const totalTaskCount = scenarios.reduce((total, scenario) => total + scenario.tasks.length, 0);
const maximumScore = totalTaskCount * 50;
const game = {
  stage: 'home',
  teamName: '',
  runId: '',
  round: 0,
  taskIndex: 0,
  wrongAnswers: 0,
  levelMistakes: [0, 0, 0],
  levelHints: [0, 0, 0],
  hintUsed: false,
  hintStage: 0,
  hintLoading: false,
  shownHint: '',
  hintStatus: '',
  startedAt: 0,
  penaltySeconds: Number(config.wrongAnswerPenaltySeconds || 20),
  hintPenaltySeconds: Number(config.hintPenaltySeconds || 30),
  result: null,
  leaderboard: [],
  leaderboardDay: '',
  leaderboardTimeZone: '',
  loading: false,
  notice: '',
  error: false,
  answerFeedback: null,
  openEvidence: []
};
let timerInterval;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function apiReady() {
  return Boolean(apiBaseUrl && !apiBaseUrl.includes('YOUR-WORKER'));
}

function clearNotice() {
  game.notice = '';
  game.error = false;
}

function noticeHtml() {
  return game.notice
    ? `<p class="notice${game.error ? ' error' : ''}" role="alert">${escapeHtml(game.notice)}</p>`
    : '';
}

function backendNotice() {
  if (apiReady()) return '';
  return `<div class="setup-notice" role="status">
    Score saving is not configured yet. Set the Worker URL in <code>public/config.js</code> before publishing the game.
  </div>`;
}

function validateTeamName(value) {
  return /^[A-Za-z0-9 _-]{2,20}$/.test(value.trim());
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function elapsedSeconds() {
  return game.startedAt ? Math.max(0, Math.floor((Date.now() - game.startedAt) / 1000)) : 0;
}

function currentPenaltySeconds() {
  const totalHints = game.levelHints.reduce((total, count) => total + count, 0);
  return game.wrongAnswers * game.penaltySeconds + totalHints * game.hintPenaltySeconds;
}

function currentLevelMaximum() {
  const scenario = scenarios[game.round];
  return scenario ? scenario.tasks.length * 50 : 0;
}

function currentLevelScore() {
  const mistakes = game.levelMistakes[game.round] || 0;
  const hints = game.levelHints[game.round] || 0;
  const earnedPoints = Math.min(currentLevelMaximum(), game.taskIndex * 50);
  return Math.max(0, earnedPoints - mistakes * 10 - hints * 15);
}

function renderHome() {
  root.innerHTML = `
    <section class="hero">
      <div class="eyebrow">A clue-based digital twin incident challenge</div>
      <h1>Investigate. Find the signal. Save the twin.</h1>
      <p>Each level begins with an incident in progress. Inspect logs and system evidence, work out what is happening, and type the correct response to unlock the next stage.</p>
      <div class="hero-signal"><span>●</span> 3 investigations <span>·</span> ${totalTaskCount} solutions to discover <span>·</span> optional hints with a score and time cost</div>
    </section>
    <section class="dashboard-grid">
      <article class="panel">
        <div class="eyebrow">Start a run</div>
        <h2 style="margin-top:12px">Enter the control room</h2>
        <p>Read the evidence carefully. Wrong answers and optional hints both cost points and time. The score is ranked first; adjusted time breaks ties.</p>
        <form id="start-form" class="form-stack">
          <label class="form-label">Team nickname
            <input class="text-input" name="teamName" maxlength="20" autocomplete="off" placeholder="e.g. Signal Squad" required>
          </label>
          <button class="button" type="submit">Start investigation</button>
        </form>
      </article>
      <article class="panel">
        <div class="eyebrow">The event</div>
        <h2 style="margin-top:12px">Solve all three incidents</h2>
        <p>Unreliable sensor data, suspicious twin access, and a mismatched update. Every solution comes from evidence in the scenario—not a multiple-choice list.</p>
        <div class="score-rule">
          <span><strong>${maximumScore}</strong> maximum points</span>
          <span><strong>Wrong: −10 pts, +20 sec</strong></span>
          <span><strong>Hint: −15 pts, +30 sec</strong></span>
          <span><strong>Fastest adjusted time</strong> breaks score ties</span>
        </div>
        <div class="button-row"><button class="button-secondary" id="open-leaderboard">View leaderboard</button></div>
      </article>
    </section>
    ${backendNotice()}
    ${noticeHtml()}
  `;

  document.getElementById('start-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const teamName = String(formData.get('teamName') || '');
    if (!validateTeamName(teamName)) {
      game.notice = 'Use a 2-20 character nickname with letters, numbers, spaces, hyphens, or underscores.';
      game.error = true;
      return renderHome();
    }
    startRun(teamName);
  });
  document.getElementById('open-leaderboard').addEventListener('click', openLeaderboard);
}

async function startRun(teamName) {
  if (!apiReady()) {
    game.notice = 'The score service is not configured yet, so a timed run cannot start.';
    game.error = true;
    return renderHome();
  }
  game.teamName = teamName.trim();
  game.stage = 'starting';
  clearNotice();
  render();
  try {
    const response = await fetch(`${apiBaseUrl}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ teamName: game.teamName })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not start the investigation.');
    game.runId = body.runId;
    game.teamName = body.teamName;
    game.round = Math.min(body.levelIndex, scenarios.length - 1);
    game.taskIndex = body.levelIndex >= scenarios.length ? scenarios[game.round].tasks.length : body.taskIndex;
    game.wrongAnswers = body.wrongAnswers;
    game.levelMistakes = body.levelMistakes;
    game.levelHints = body.levelHints;
    game.hintUsed = body.hintUsed;
    game.hintStage = Number(body.hintStage || 0);
    game.startedAt = Date.parse(body.startedAt);
    game.penaltySeconds = body.wrongAnswerPenaltySeconds;
    game.hintPenaltySeconds = body.hintPenaltySeconds;
    game.shownHint = '';
    game.hintStatus = '';
    game.answerFeedback = body.resumed ? {
      correct: true,
      message: 'Your saved investigation has been restored.'
    } : null;
    game.openEvidence = [];
    game.stage = body.levelIndex >= scenarios.length ? 'levelComplete' : 'game';
  } catch (error) {
    game.stage = 'home';
    game.notice = error.message || 'Could not connect to the investigation service.';
    game.error = true;
  }
  render();
}

function levelNav() {
  return `<nav class="level-nav" aria-label="Investigation levels">
    ${scenarios.map((scenario, index) => {
      const solved = index < game.round || (game.stage === 'levelComplete' && index === game.round);
      const state = solved ? 'complete' : index === game.round ? 'active' : 'locked';
      const label = solved ? 'Solved' : index === game.round ? 'Investigating' : 'Locked';
      return `<div class="level-step ${state}" aria-current="${index === game.round ? 'step' : 'false'}">
        <span class="level-number">${index < game.round ? '✓' : index + 1}</span>
        <span><strong>${escapeHtml(scenario.title)}</strong><small>${label}</small></span>
      </div>`;
    }).join('')}
  </nav>`;
}

function currentSystem(scenario) {
  return game.stage === 'levelComplete' ? scenario.completionSystem : scenario.system;
}

function renderTimer() {
  return `<div class="stat"><span class="stat-label">Level points</span><span class="stat-value">${currentLevelScore()} / ${currentLevelMaximum()}</span></div>
    <div class="stat time-stat">
      <span class="stat-label">Adjusted time</span>
      <span class="stat-value timer" id="adjusted-time">${formatTime(elapsedSeconds() + currentPenaltySeconds())}</span>
      <small id="time-detail">Elapsed ${formatTime(elapsedSeconds())} + ${formatTime(currentPenaltySeconds())} penalty</small>
    </div>`;
}

function startTimer() {
  clearInterval(timerInterval);
  const update = () => {
    const adjusted = document.getElementById('adjusted-time');
    const detail = document.getElementById('time-detail');
    if (!adjusted || !detail) {
      clearInterval(timerInterval);
      return;
    }
    const elapsed = elapsedSeconds();
    const penalty = currentPenaltySeconds();
    adjusted.textContent = formatTime(elapsed + penalty);
    detail.textContent = `Elapsed ${formatTime(elapsed)} + ${formatTime(penalty)} penalty`;
  };
  update();
  timerInterval = setInterval(update, 1000);
}

function renderTaskProgress(scenario) {
  return scenario.tasks.map((task, index) => {
    const solved = index < game.taskIndex || game.stage === 'levelComplete';
    const active = index === game.taskIndex && game.stage === 'game';
    return `<div class="objective-row${solved ? ' done' : ''}${active ? ' active-task' : ''}">
      <span class="objective-check">${solved ? '✓' : index + 1}</span>
      <span>${escapeHtml(task.title)}</span>
    </div>`;
  }).join('');
}

function renderEvidence(scenario) {
  return scenario.evidence.map((item, index) => `
    <details class="evidence-card" ${game.openEvidence.includes(index) ? 'open' : ''}>
      <summary><span class="evidence-index">0${index + 1}</span>${escapeHtml(item.title)}<span class="evidence-toggle">Inspect</span></summary>
      <p>${escapeHtml(item.content)}</p>
    </details>`).join('');
}

function renderSystem(scenario) {
  return currentSystem(scenario).map((item) => `<article class="system-node${item.alert ? ' alert' : ''}">
    <span class="node-status">${escapeHtml(item.status)}</span>
    <strong>${escapeHtml(item.value)}</strong>
    <small>${escapeHtml(item.name)}</small>
  </article>`).join('');
}

function renderInvestigation() {
  const scenario = scenarios[game.round];
  if (!scenario) return renderHome();
  const task = scenario.tasks[game.taskIndex];
  if (!task) return renderLevelComplete();

  root.innerHTML = `
    ${levelNav()}
    <div class="panel-heading control-room-heading">
      <div>
        <div class="eyebrow">Team ${escapeHtml(game.teamName)} · Incident ${game.round + 1} of ${scenarios.length}</div>
        <h1 class="level-title">${escapeHtml(scenario.title)}</h1>
        <p>${escapeHtml(scenario.setting)}</p>
      </div>
      <div class="stats-row">${renderTimer()}</div>
    </div>
    <div class="mission-banner">
      <span class="mission-mark">INCIDENT</span>
      <p>${escapeHtml(scenario.objective)}</p>
      <span class="mission-progress">Solution ${game.taskIndex + 1} / ${scenario.tasks.length}</span>
    </div>
    <div class="control-grid">
      <section class="panel evidence-panel">
        <div class="section-heading">
          <div><div class="eyebrow">Forensic workspace</div><h2>Inspect the evidence</h2></div>
          <span class="system-live"><i></i> SIMULATED</span>
        </div>
        <div class="system-grid">${renderSystem(scenario)}</div>
        <div class="evidence-list">
          <div class="eyebrow">Evidence locker · open each file to investigate</div>
          ${renderEvidence(scenario)}
        </div>
        <div class="objective-list">
          <div class="eyebrow">Investigation progress</div>
          ${renderTaskProgress(scenario)}
        </div>
      </section>
      <section class="panel solve-panel">
        <div class="eyebrow">Investigation terminal</div>
        <div class="task-heading">
          <span class="task-number">0${game.taskIndex + 1}</span>
          <h2>${escapeHtml(task.title)}</h2>
        </div>
        <p class="task-prompt">${escapeHtml(task.prompt)}</p>
        <form id="answer-form" class="answer-form">
          <label class="form-label" for="answer-input">Your solution</label>
          <input class="text-input answer-input" id="answer-input" name="answer" maxlength="100" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(task.placeholder)}" required>
          <button class="button" id="submit-answer" type="submit" ${game.hintLoading ? 'disabled' : ''}>Submit solution</button>
        </form>
        ${game.answerFeedback ? `<p class="answer-feedback${game.answerFeedback.correct ? ' correct' : ' incorrect'}" role="status">${escapeHtml(game.answerFeedback.message)}</p>` : ''}
        <div class="hint-box">
          <button class="button-secondary" id="reveal-hint" type="button" ${game.hintLoading ? 'disabled' : ''}>
            ${game.hintLoading ? 'Checking hint…' : game.hintStage < (task.hintCount || 1)
    ? `Take hint ${game.hintStage + 1} (−15 points, +${game.hintPenaltySeconds} seconds)`
    : game.hintStage > 1 ? 'Show second hint (no extra penalty)' : 'Show used hint (no extra penalty)'}
          </button>
          ${game.shownHint ? `<p class="hint-text" role="status"><strong>Hint:</strong> ${escapeHtml(game.shownHint)}</p>` : ''}
          ${game.hintStatus ? `<p class="hint-status" role="status">${escapeHtml(game.hintStatus)}</p>` : ''}
        </div>
        <div class="penalty-callout"><strong>Scoring:</strong> A wrong answer adds ${game.penaltySeconds} seconds and costs 10 points. A hint costs 15 points and adds ${game.hintPenaltySeconds} seconds. Review the evidence before deciding.</div>
        <div class="button-row"><button class="button-secondary" type="button" id="save-exit">Save and exit</button></div>
        ${noticeHtml()}
      </section>
    </div>
  `;

  root.querySelectorAll('.evidence-card').forEach((details, index) => {
    details.addEventListener('toggle', () => {
      if (details.open && !game.openEvidence.includes(index)) game.openEvidence.push(index);
      if (!details.open) game.openEvidence = game.openEvidence.filter((value) => value !== index);
    });
  });
  document.getElementById('answer-form').addEventListener('submit', submitAnswer);
  document.getElementById('reveal-hint').addEventListener('click', revealHint);
  document.getElementById('save-exit').addEventListener('click', goHome);
  document.getElementById('answer-input').focus();
  startTimer();
}

async function revealHint() {
  const scenario = scenarios[game.round];
  const task = scenario.tasks[game.taskIndex];
  game.hintLoading = true;
  game.hintStatus = '';
  clearNotice();
  renderInvestigation();

  try {
    const response = await fetch(`${apiBaseUrl}/api/runs/${encodeURIComponent(game.runId)}/hint`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ levelId: scenario.id, taskId: task.id })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not reveal the hint.');
    game.levelHints[game.round] = body.hintUses;
    game.hintUsed = body.hintUsed;
    game.hintStage = body.hintStage;
    game.shownHint = body.hint;
    game.hintStatus = body.alreadyUsed && body.canRevealAnotherHint
      ? `This hint was already counted. You can reveal hint ${body.hintStage + 1} for the usual penalty.`
      : body.alreadyUsed
        ? 'This hint was already counted; showing it again does not add another penalty.'
      : `Hint penalty applied: −${body.pointsLost} points and +${body.penaltySeconds} seconds.`;
  } catch (error) {
    game.notice = error.message || 'Could not connect to the investigation service.';
    game.error = true;
  } finally {
    game.hintLoading = false;
    renderInvestigation();
  }
}

async function submitAnswer(event) {
  event.preventDefault();
  if (game.hintLoading) return;
  const scenario = scenarios[game.round];
  const task = scenario.tasks[game.taskIndex];
  const input = document.getElementById('answer-input');
  const button = document.getElementById('submit-answer');
  const answer = input.value.trim();
  if (!answer) return;

  button.disabled = true;
  button.textContent = 'Checking evidence…';
  try {
    const response = await fetch(`${apiBaseUrl}/api/runs/${encodeURIComponent(game.runId)}/answer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ levelId: scenario.id, taskId: task.id, answer })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not check the solution.');
    game.wrongAnswers = body.wrongAnswers;
    game.hintUsed = body.hintUsed;
    if (!body.correct) {
      game.levelMistakes[game.round] = body.levelWrongAnswers;
      game.answerFeedback = {
        correct: false,
        message: `${body.message} −${body.pointsLost} points and +${body.penaltySeconds} seconds added. Recheck the evidence.`
      };
      input.value = '';
      return renderInvestigation();
    }

    game.levelMistakes[game.round] = body.levelWrongAnswers;
    game.levelHints[game.round] = body.levelHintUses;
    game.answerFeedback = { correct: true, message: body.message };
    if (body.levelComplete) {
      game.taskIndex = scenario.tasks.length;
      game.stage = 'levelComplete';
      game.runComplete = body.runComplete;
      return renderLevelComplete();
    }
    game.taskIndex += 1;
    game.hintStage = 0;
    game.hintStatus = '';
    game.shownHint = '';
    game.openEvidence = [];
    renderInvestigation();
  } catch (error) {
    game.notice = error.message || 'Could not connect to the investigation service.';
    game.error = true;
    renderInvestigation();
  }
}

function renderLevelComplete() {
  const scenario = scenarios[game.round];
  if (!scenario) return renderHome();
  const lastLevel = game.round === scenarios.length - 1;
  root.innerHTML = `
    ${levelNav()}
    <section class="panel finish-card level-finish">
      <div class="eyebrow">${lastLevel ? 'All incidents resolved' : `Incident ${game.round + 1} solved`}</div>
      <h1>${lastLevel ? 'Investigation complete.' : 'Good investigation.'}</h1>
      <p>${escapeHtml(scenario.completeMessage)}</p>
      <div class="system-grid completion-grid">${renderSystem(scenario)}</div>
      <div class="stats-row results-breakdown">
        <div class="stat"><span class="stat-label">Level score</span><span class="stat-value">${currentLevelScore()} / ${currentLevelMaximum()}</span></div>
        <div class="stat"><span class="stat-label">Current adjusted time</span><span class="stat-value">${formatTime(elapsedSeconds() + currentPenaltySeconds())}</span></div>
        <div class="stat"><span class="stat-label">Mistakes and hints</span><span class="stat-value">${game.wrongAnswers} wrong · ${game.levelHints.reduce((total, count) => total + count, 0)} hints</span></div>
      </div>
      ${game.answerFeedback ? `<p class="answer-feedback correct" role="status">${escapeHtml(game.answerFeedback.message)}</p>` : ''}
      <div class="button-row">
        ${lastLevel
          ? '<button class="button" type="button" id="complete-run">Submit final result</button>'
          : `<button class="button" type="button" id="next-level">Start incident ${game.round + 2}</button>`}
        <button class="button-secondary" type="button" id="level-leaderboard">Leaderboard</button>
      </div>
      ${noticeHtml()}
    </section>
  `;
  const nextLevel = document.getElementById('next-level');
  if (nextLevel) {
    nextLevel.addEventListener('click', () => {
      game.round += 1;
      game.taskIndex = 0;
      game.hintUsed = false;
      game.hintStage = 0;
      game.shownHint = '';
      game.hintStatus = '';
      game.answerFeedback = null;
      game.openEvidence = [];
      game.stage = 'game';
      renderInvestigation();
    });
  }
  const completeRun = document.getElementById('complete-run');
  if (completeRun) completeRun.addEventListener('click', submitRun);
  document.getElementById('level-leaderboard').addEventListener('click', openLeaderboard);
}

async function submitRun() {
  game.stage = 'submitting';
  clearNotice();
  render();
  try {
    const response = await fetch(`${apiBaseUrl}/api/runs/${encodeURIComponent(game.runId)}/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' }
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not save your final result.');
    game.result = body.score;
    game.stage = 'result';
  } catch (error) {
    game.stage = 'submission-error';
    game.notice = error.message || 'Could not connect to the score service.';
    game.error = true;
  }
  render();
}

function renderStarting() {
  root.innerHTML = `<section class="panel finish-card">
    <div class="eyebrow">Preparing investigation</div>
    <h2>Opening the control room…</h2>
    <p>Your timed run is starting.</p>
  </section>`;
}

function renderSubmitting() {
  root.innerHTML = `<section class="panel finish-card">
    <div class="eyebrow">Saving final result</div>
    <h2>Scoring the completed investigations…</h2>
    <p>Your adjusted time is calculated by the score service and saved to the event leaderboard.</p>
  </section>`;
}

function renderSubmissionError() {
  root.innerHTML = `<section class="panel finish-card">
    <div class="eyebrow">Result not saved</div>
    <h2>Your investigation is still complete.</h2>
    <p>${escapeHtml(game.notice)}</p>
    <div class="button-row">
      <button class="button" type="button" id="retry-submit">Try submission again</button>
      <button class="button-secondary" type="button" id="back-home">Back to home</button>
    </div>
  </section>`;
  document.getElementById('retry-submit').addEventListener('click', submitRun);
  document.getElementById('back-home').addEventListener('click', goHome);
}

function renderResults() {
  const result = game.result;
  root.innerHTML = `
    <section class="panel finish-card">
      <div class="eyebrow">Investigations complete · result saved</div>
      <h1>The twin is secure.</h1>
      <p>${escapeHtml(game.teamName)}, your team scored <strong>${result.total} / ${maximumScore}</strong>.</p>
      <div class="stats-row results-breakdown">
        ${result.levels ? result.levels.map((level) => `<div class="stat">
          <span class="stat-label">${escapeHtml(level.title)}</span><span class="stat-value">${level.score} / ${scenarios.find((scenario) => scenario.id === level.id).tasks.length * 50}</span>
        </div>`).join('') : scenarios.map((scenario) => `<div class="stat">
          <span class="stat-label">${escapeHtml(scenario.title)}</span><span class="stat-value">${scenario.tasks.length * 50} / ${scenario.tasks.length * 50}</span>
        </div>`).join('')}
      </div>
      <div class="time-result">
        <span class="stat-label">Final adjusted time</span>
        <strong>${formatTime(result.finalTimeSeconds)}</strong>
        <span>Elapsed ${formatTime(result.elapsedSeconds)} + ${formatTime(result.penaltySeconds)} for ${result.wrongAnswers} wrong ${result.wrongAnswers === 1 ? 'answer' : 'answers'} and ${result.hintUses || 0} ${(result.hintUses || 0) === 1 ? 'hint' : 'hints'}</span>
      </div>
      <div class="scenario-results">
        ${scenarios.map((scenario) => `<article class="feedback-card">
          <strong>${escapeHtml(scenario.title)}</strong><p>${escapeHtml(scenario.completeMessage)}</p>
        </article>`).join('')}
      </div>
      <div class="button-row">
        <button class="button" id="results-leaderboard">View leaderboard</button>
        <button class="button-secondary" id="new-team">Next team</button>
      </div>
    </section>
  `;
  document.getElementById('results-leaderboard').addEventListener('click', openLeaderboard);
  document.getElementById('new-team').addEventListener('click', () => {
    resetToHome();
    renderHome();
  });
}

function renderLeaderboard() {
  const rows = game.leaderboard.map((team, index) => `
    <div class="leader-row">
      <span class="leader-rank">${String(index + 1).padStart(2, '0')}</span>
      <strong class="leader-name">${escapeHtml(team.teamName)}</strong>
      <span class="leader-score">${team.score} / ${maximumScore}</span>
      <span class="leader-time">${formatTime(team.finalTimeSeconds)}</span>
    </div>`).join('');
  root.innerHTML = `
    <section class="panel leaderboard-page">
      <div class="panel-heading">
        <div><div class="eyebrow">Daily standings</div><h1>Leaderboard</h1><p>${game.leaderboardDay ? `For ${escapeHtml(game.leaderboardDay)} (${escapeHtml(game.leaderboardTimeZone)}). ` : ''}Highest score ranks first; fastest adjusted time breaks ties.</p></div>
        <div class="button-row">
          <button class="button-secondary" id="refresh-leaderboard" ${game.loading ? 'disabled' : ''}>${game.loading ? 'Loading…' : 'Refresh'}</button>
          <button class="button-secondary" id="home-button">Back to game</button>
        </div>
      </div>
      <div class="leaderboard-head"><span>Rank</span><span>Team</span><span>Score</span><span>Adjusted time</span></div>
      ${game.loading ? '<div class="empty-state">Loading saved scores…</div>' : rows || '<div class="empty-state">No teams have submitted yet.</div>'}
      ${backendNotice()}
      ${noticeHtml()}
    </section>
  `;
  document.getElementById('refresh-leaderboard').addEventListener('click', loadLeaderboard);
  document.getElementById('home-button').addEventListener('click', goHome);
}

async function loadLeaderboard() {
  if (!apiReady()) {
    game.loading = false;
    game.notice = 'The score service is not configured yet.';
    game.error = true;
    return renderLeaderboard();
  }
  game.loading = true;
  clearNotice();
  renderLeaderboard();
  try {
    const response = await fetch(`${apiBaseUrl}/api/leaderboard`);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not load the leaderboard.');
    game.leaderboard = body.teams;
    game.leaderboardDay = body.eventDay;
    game.leaderboardTimeZone = body.eventTimeZone;
  } catch (error) {
    game.notice = error.message || 'Could not connect to the score service.';
    game.error = true;
  } finally {
    game.loading = false;
    renderLeaderboard();
  }
}

function openLeaderboard() {
  if (location.hash !== '#leaderboard') {
    location.hash = 'leaderboard';
    return;
  }
  game.stage = 'leaderboard';
  loadLeaderboard();
}

function resetToHome() {
  clearInterval(timerInterval);
  game.stage = 'home';
  game.teamName = '';
  game.runId = '';
  game.round = 0;
  game.taskIndex = 0;
  game.wrongAnswers = 0;
  game.levelMistakes = [0, 0, 0];
  game.levelHints = [0, 0, 0];
  game.hintUsed = false;
  game.hintStage = 0;
  game.hintLoading = false;
  game.shownHint = '';
  game.hintStatus = '';
  game.startedAt = 0;
  game.result = null;
  game.answerFeedback = null;
  game.openEvidence = [];
  clearNotice();
  if (location.hash) history.replaceState(null, '', `${location.pathname}${location.search}`);
}

function goHome() {
  resetToHome();
  renderHome();
}

function render() {
  switch (game.stage) {
    case 'starting': return renderStarting();
    case 'game': return renderInvestigation();
    case 'levelComplete': return renderLevelComplete();
    case 'submitting': return renderSubmitting();
    case 'submission-error': return renderSubmissionError();
    case 'result': return renderResults();
    case 'leaderboard': return renderLeaderboard();
    default: return renderHome();
  }
}

window.addEventListener('hashchange', () => {
  if (location.hash === '#leaderboard') openLeaderboard();
  else if (game.stage === 'leaderboard') goHome();
});

if (location.hash === '#leaderboard') {
  game.stage = 'leaderboard';
  loadLeaderboard();
} else {
  render();
}
