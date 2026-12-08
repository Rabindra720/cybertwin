export const MAX_TEAMS = 15;
export const WRONG_ANSWER_PENALTY_SECONDS = 20;
export const WRONG_ANSWER_POINT_PENALTY = 10;
export const HINT_PENALTY_SECONDS = 30;
export const HINT_POINT_PENALTY = 15;
export const POINTS_PER_TASK = 50;

export const LEVEL_MISTAKE_COLUMNS = [
  'sensor_wrong_answers',
  'access_wrong_answers',
  'update_wrong_answers'
];
export const LEVEL_HINT_COLUMNS = [
  'sensor_hint_uses',
  'access_hint_uses',
  'update_hint_uses'
];
export const LEVEL_HINT_PROPERTIES = ['sensorHintUses', 'accessHintUses', 'updateHintUses'];

export const LEVELS = [
  {
    id: 'sensor',
    title: 'The Impossible Temperature',
    tasks: [
      {
        id: 'sensor-outlier',
        acceptedAnswers: ['S19'],
        hint: 'A sudden jump could be real. Check which sensor has expired calibration, then compare it with the other readings.',
        message: 'Correct. S-19 is the outlier; the other two readings remain consistent.'
      },
      {
        id: 'trusted-pair',
        acceptedAnswers: ['S17S18', 'S18S17'],
        hint: 'Keep both sensors with valid calibration whose readings stay within 0.3 °C of each other.',
        message: 'Correct. Keep S-17 and S-18 as the trusted pair.'
      }
    ]
  },
  {
    id: 'access',
    title: 'The 02:14 Login',
    tasks: [
      {
        id: 'account-id',
        acceptedAnswers: ['MAINTSERVICE04'],
        hint: 'Find the authentication event at 02:14 from gateway GW-77, then match it to its account.',
        message: 'Correct. That service account produced the unapproved session.'
      },
      {
        id: 'session-id',
        acceptedAnswers: ['SESSIONA7'],
        hint: 'The suspicious session began at 02:14 through the unapproved gateway, not from the known workstation.',
        message: 'Correct. SESSION-A7 is the session to contain; preserve its audit trail.'
      }
    ]
  },
  {
    id: 'update',
    title: 'The Update That Does Not Match',
    tasks: [
      {
        id: 'hold-command',
        acceptedAnswers: ['HOLD'],
        hint: 'The received fingerprint does not match the signed manifest, so prevent the queued rollout.',
        message: 'Correct. Hold the package outside production while the mismatch is investigated.'
      },
      {
        id: 'live-version',
        acceptedAnswers: ['482'],
        hint: 'Keep the connector version identified as live and verified in the recovery status evidence.',
        message: 'Correct. Keep verified version 4.8.2 active during review.'
      },
      {
        id: 'fingerprint-differences',
        acceptedAnswers: ['8'],
        hint: 'Line up the eight hexadecimal characters in the approved and received prefixes, then count the positions that differ.',
        message: 'Correct. All eight positions differ, confirming this is not a minor formatting discrepancy.'
      },
      {
        id: 'release-decision',
        acceptedAnswers: ['HOLDPRESERVERETRIEVEVERIFYTESTCONFIRMROLLBACKAPPROVE'],
        hint: 'Start by containing the rollout and preserving the package and logs. Because the mirror is untrusted, retrieve a verified release through the approved channel before testing. Do not let the deadline bypass the release controls.',
        secondHint: 'Keyword bank (not in order): APPROVE, VERIFY, HOLD, TEST, RETRIEVE, PRESERVE, CONFIRM ROLLBACK. First stop the queued rollout and keep the package and logs intact. Obtain a fresh release through the approved vendor channel and validate its signature and fingerprint against trusted information. Then exercise it in isolated staging, confirm the tested recovery path, and authorize a controlled rollout only if all checks pass.',
        message: 'Correct. You prioritized containment and evidence, then required trusted verification, safe testing, and a confirmed recovery path before approval.'
      }
    ]
  }
];

export function levelScore(levelIndex, wrongAnswers, hintUses) {
  const level = LEVELS[levelIndex];
  const maximumPoints = level ? level.tasks.length * POINTS_PER_TASK : 0;
  return Math.max(
    0,
    maximumPoints - wrongAnswers * WRONG_ANSWER_POINT_PENALTY - hintUses * HINT_POINT_PENALTY
  );
}

export function validateTeamName(value) {
  return typeof value === 'string' && /^[A-Za-z0-9 _-]{2,20}$/.test(value.trim())
    ? value.trim()
    : null;
}

export function normalizeAnswer(value) {
  return typeof value === 'string' ? value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}

export function getTask(levelIndex, taskIndex) {
  const level = LEVELS[levelIndex];
  return level && level.tasks[taskIndex] ? level.tasks[taskIndex] : null;
}

export function isCorrectAnswer(task, answer) {
  if (!task || typeof answer !== 'string' || answer.length > 100) return false;
  const normalized = normalizeAnswer(answer);
  return task.acceptedAnswers.includes(normalized);
}
