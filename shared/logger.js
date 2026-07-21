const fs = require('fs');
const path = require('path');

const logsDir = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

for (const appName of ['app-a', 'app-b']) {
  const file = path.join(logsDir, `${appName}-events.json`);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, '[]');
  }
}

const allowedKeys = [
  'participantId',
  'appName',
  'taskName',
  'taskStartTime',
  'taskEndTime',
  'errorCount',
  'navigationSteps',
  'authMethod',
  'startedWith'
];

function normalizeEntry(entry = {}) {
  const safeEntry = {};

  if (entry.participantId) {
    safeEntry.participantId = String(entry.participantId);
  } else {
    safeEntry.participantId = 'P-' + Date.now();
  }

  if (entry.appName === 'app-a' || entry.appName === 'app-b') {
    safeEntry.appName = entry.appName;
  } else {
    safeEntry.appName = 'app-a';
  }

  if (['registration', 'login', 'password-recovery', 'protected-page'].includes(entry.taskName)) {
    safeEntry.taskName = entry.taskName;
  } else {
    safeEntry.taskName = 'login';
  }

  safeEntry.taskStartTime = entry.taskStartTime || new Date().toISOString();
  safeEntry.taskEndTime = entry.taskEndTime || new Date().toISOString();

  safeEntry.errorCount = Number.isInteger(entry.errorCount) ? entry.errorCount : 0;

  if (Array.isArray(entry.navigationSteps)) {
    safeEntry.navigationSteps = entry.navigationSteps
      .filter((step) => typeof step === 'string' && step.trim())
      .map((step) => step.trim());
  } else {
    safeEntry.navigationSteps = [];
  }

  if (safeEntry.appName === 'app-b' && ['password', 'passphrase', 'graphical'].includes(entry.authMethod)) {
    safeEntry.authMethod = entry.authMethod;
  } else if (safeEntry.appName === 'app-a' && entry.authMethod === 'password') {
    safeEntry.authMethod = 'password';
  } else {
    safeEntry.authMethod = safeEntry.appName === 'app-b' ? 'password' : 'password';
  }

  if (entry.startedWith === 'app-a-first' || entry.startedWith === 'app-b-first') {
    safeEntry.startedWith = entry.startedWith;
  } else {
    safeEntry.startedWith = 'app-a-first';
  }

  Object.keys(entry).forEach((key) => {
    if (!allowedKeys.includes(key)) delete entry[key];
  });

  return safeEntry;
}

function log(entry) {
  const normalizedEntry = normalizeEntry(entry);
  const file = path.join(logsDir, `${normalizedEntry.appName}-events.json`);
  let existing = [];

  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) existing = parsed;
    } catch {
      existing = [];
    }
  }

  existing.push(normalizedEntry);
  fs.writeFileSync(file, JSON.stringify(existing, null, 2));
}

module.exports = { log };
