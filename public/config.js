'use strict';

const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
window.TWINGUARD_CONFIG = Object.freeze({
  apiBaseUrl: isLocal ? 'http://127.0.0.1:8787' : 'https://YOUR-WORKER.workers.dev',
  wrongAnswerPenaltySeconds: 20
});
