'use strict';

const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
window.TWINGUARD_CONFIG = Object.freeze({
  apiBaseUrl: isLocal ? 'http://127.0.0.1:8787' : 'https://twinguard-score-api.twinguard-demo.workers.dev',
  wrongAnswerPenaltySeconds: 20
});
