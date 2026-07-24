const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const speakeasy = require('speakeasy');
const qrcode = require('qrcode');
const path = require('path');
const logger = require('../shared/logger');

const app = express();
const PORT = 3001;
const users = {};
let sessionCount = 0;

function getStartedWith() {
  return sessionCount % 2 === 0 ? 'app-a-first' : 'app-b-first';
}

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
const SESSION_TIMEOUT_MS = 5 * 60 * 1000;

app.use(session({
  secret: 'app-a-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: SESSION_TIMEOUT_MS }
}));

function requireAuth(req, res, next) {
  if (req.session && req.session.userId && req.session.totpVerified) {
    if (req.session.expiresAt && Date.now() > req.session.expiresAt) {
      return req.session.destroy(() => res.redirect('/login'));
    }
    return next();
  }
  res.redirect('/login');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getUserKey(username) {
  return crypto.createHash('sha256').update(String(username || '').trim().toLowerCase()).digest('hex');
}

function renderBrandMarkup(intro) {
  return `
    <div class="brand">
      <div class="brand-mark">SA</div>
      <div>
        <div class="brand-title">Secure Access Portal</div>
        <div class="brand-caption">A study-ready sign-in experience</div>
      </div>
    </div>
    <p class="page-intro">${escapeHtml(intro)}</p>`;
}

function renderRegisterPage(res, { errors = [], username = '' } = {}) {
  const errorMarkup = errors.length
    ? `<ul class="error-list">${errors.map((message) => `<li>${escapeHtml(message)}</li>`).join('')}</ul>`
    : '';

  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Register - App A</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          ${renderBrandMarkup('Create your account to continue.')}
          <h2>Create Account</h2>
          ${errorMarkup}
          <form method="POST" action="/register">
            <label for="username">Username</label>
            <input id="username" type="text" name="username" value="${escapeHtml(username)}" required>

            <label for="password">Password</label>
            <input id="password" type="password" name="password" required>

            <button type="submit" class="btn">Register</button>
          </form>
          <div class="links"><a href="/login">Log in</a></div>
        </div>
      </body>
    </html>`);
}

function renderLoginPage(res, { message = '' } = {}) {
  const messageMarkup = message ? `<p class="status-message">${escapeHtml(message)}</p>` : '';
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Login - App A</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          ${renderBrandMarkup('Use your account details to continue.')}
          <h2>Log In</h2>
          ${messageMarkup}
          <form method="POST" action="/login">
            <label for="username">Username</label>
            <input id="username" type="text" name="username" required>

            <label for="password">Password</label>
            <input id="password" type="password" name="password" required>

            <button type="submit" class="btn">Log In</button>
          </form>
        </div>
      </body>
    </html>`);
}

function renderTOTPPage(res, { error = '' } = {}) {
  const errorMarkup = error ? `<p class="status-message">${escapeHtml(error)}</p>` : '';
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>2FA - App A</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          ${renderBrandMarkup('Enter the verification code from your authenticator app.')}
          <h2>Two-Factor Authentication</h2>
          ${errorMarkup}
          <form method="POST" action="/verify-totp">
            <label for="token">Authentication Code</label>
            <input id="token" type="number" name="token" placeholder="000000" maxlength="6" autocomplete="one-time-code" required>

            <button type="submit" class="btn">Verify</button>
          </form>
        </div>
      </body>
    </html>`);
}

function renderRecoveryPage(res, { message = '' } = {}) {
  const messageMarkup = message ? `<p class="status-message">${escapeHtml(message)}</p>` : '';
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Recovery - App A</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          ${renderBrandMarkup('Recover access to your account securely.')}
          <h2>Account Recovery</h2>
          ${messageMarkup}
          <form method="POST" action="/recover">
            <label for="username">Username</label>
            <input id="username" type="text" name="username" required>

            <button type="submit" class="btn">Submit</button>
          </form>
        </div>
      </body>
    </html>`);
}

function renderProtectedPage(res, username) {
  const templatePath = path.join(__dirname, 'views', 'protected.html');
  const template = fs.readFileSync(templatePath, 'utf8');
  const html = template
    .replace('{{USERNAME}}', escapeHtml(username || 'there'))
    .replace('{{DATE}}', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
    .replace('{{APP_LABEL}}', 'Application A — Security Oriented');
  res.send(html);
}

function renderDashboardView(res, username, viewFile, title, intro) {
  const templatePath = path.join(__dirname, 'views', viewFile);
  const template = fs.readFileSync(templatePath, 'utf8');
  const html = template
    .replace(/{{USERNAME}}/g, escapeHtml(username || 'there'))
    .replace('{{DATE}}', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
    .replace(/{{APP_LABEL}}/g, 'Application A — Security Oriented')
    .replace(/{{PAGE_TITLE}}/g, escapeHtml(title))
    .replace(/{{PAGE_INTRO}}/g, escapeHtml(intro));
  res.send(html);
}

function renderReauthPage(res, { error = '', next = '/protected', intro = 'This action requires you to confirm your identity again.' } = {}) {
  const templatePath = path.join(__dirname, 'views', 'reauth.html');
  const template = fs.readFileSync(templatePath, 'utf8');
  const errorMarkup = error ? `<p class="status-message">${escapeHtml(error)}</p>` : '';
  const html = template
    .replace('{{INTRO}}', escapeHtml(intro))
    .replace('{{ERROR}}', errorMarkup)
    .replace('{{NEXT}}', escapeHtml(next));
  res.send(html);
}

function renderConfirmationPage(res, { title, message }) {
  const templatePath = path.join(__dirname, 'views', 'confirmation.html');
  const template = fs.readFileSync(templatePath, 'utf8');
  const html = template
    .replace(/{{APP_LABEL}}/g, 'Application A — Security Oriented')
    .replace(/{{PAGE_TITLE}}/g, escapeHtml(title))
    .replace('{{MESSAGE}}', escapeHtml(message));
  res.send(html);
}

const REAUTH_WINDOW_MS = 2 * 60 * 1000;

function requireFreshReauth(req, res, next) {
  const reauthAt = req.session.reauthAt || 0;
  if (Date.now() - reauthAt < REAUTH_WINDOW_MS) return next();
  req.session.pendingReauthNext = req.originalUrl;
  res.redirect('/reauth');
}

function logProtectedNavigation(req, routeName, start = Date.now()) {
  logger.log({
    participantId: req.session.participantId || 'P-' + Date.now(),
    appName: 'app-a',
    taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(),
    taskEndTime: new Date().toISOString(),
    errorCount: 0,
    navigationSteps: [routeName],
    authMethod: req.session.authMethod || 'password',
    startedWith: getStartedWith()
  });
}

app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'register.html'));
});

app.post('/register', async (req, res) => {
  const start = Date.now();
  const startedWith = getStartedWith();
  sessionCount += 1;
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const userKey = getUserKey(username);
  const participantId = 'P-' + Date.now();
  const errors = [];

  if (!username) errors.push('Please enter a username.');
  if (!password || password.length < 12) errors.push('Password must be at least 12 characters.');
  if (!/[A-Z]/.test(password || '')) errors.push('Password must include an uppercase letter.');
  if (!/[a-z]/.test(password || '')) errors.push('Password must include a lowercase letter.');
  if (!/[0-9]/.test(password || '')) errors.push('Password must include a number.');
  if (!/[^A-Za-z0-9]/.test(password || '')) errors.push('Password must include a special character.');
  if (users[userKey]) errors.push('Username already exists.');

  if (errors.length > 0) {
    logger.log({ participantId, appName: 'app-a', taskName: 'registration',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
      errorCount: errors.length, navigationSteps: ['register'], authMethod: 'password', startedWith });
    return renderRegisterPage(res, { errors, username });
  }

  const hash = await bcrypt.hash(password, 10);
  const secret = speakeasy.generateSecret({ name: `AppA (${userKey})` });
  users[userKey] = { hash, totpSecret: secret.base32, participantId };
  const qrUrl = await qrcode.toDataURL(secret.otpauth_url);
  logger.log({ participantId, appName: 'app-a', taskName: 'registration',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
    errorCount: 0, navigationSteps: ['register', 'totp-setup'], authMethod: 'password', startedWith });
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Set up 2FA</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          <h2>Set Up Two-Factor Authentication</h2>
          <img src="${qrUrl}" alt="QR Code" class="qr-code">
          <p class="status-message">Scan the QR code with Google Authenticator.</p>
          <div class="links"><a href="/login">Continue</a></div>
        </div>
      </body>
    </html>`);
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.post('/login', async (req, res) => {
  const start = Date.now();
  const startedWith = getStartedWith();
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const userKey = getUserKey(username);
  const participantId = 'P-' + Date.now();
  const user = users[userKey];
  if (!user || !(await bcrypt.compare(password, user.hash))) {
    logger.log({ participantId, appName: 'app-a', taskName: 'login',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
      errorCount: 1, navigationSteps: ['login'], authMethod: 'password', startedWith });
    return renderLoginPage(res, { message: 'Authentication failed.' });
  }
  req.session.userId = userKey;
  req.session.username = username;
  req.session.totpVerified = false;
  req.session.loginStart = start;
  req.session.participantId = participantId;
  logger.log({ participantId, appName: 'app-a', taskName: 'login',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
    errorCount: 0, navigationSteps: ['login', 'verify-totp'], authMethod: 'password', startedWith });
  res.redirect('/verify-totp');
});

app.get('/verify-totp', (req, res) => {
  if (!req.session.userId) return res.redirect('/login');
  res.sendFile(path.join(__dirname, 'views', 'totp.html'));
});

app.post('/verify-totp', (req, res) => {
  const { token } = req.body;
  const user = users[req.session.userId];
  const verified = speakeasy.totp.verify({
    secret: user.totpSecret, encoding: 'base32', token, window: 1
  });
  if (!verified) {
    logger.log({ participantId: req.session.participantId, appName: 'app-a', taskName: 'login',
      taskStartTime: new Date(req.session.loginStart).toISOString(),
      taskEndTime: new Date().toISOString(), errorCount: 1,
      navigationSteps: ['login', 'verify-totp'], authMethod: 'password', startedWith: getStartedWith() });
    return renderTOTPPage(res, { error: 'Invalid authentication code.' });
  }
  req.session.totpVerified = true;
  req.session.reauthAt = Date.now();
  req.session.expiresAt = Date.now() + SESSION_TIMEOUT_MS;
  logger.log({ participantId: req.session.participantId, appName: 'app-a', taskName: 'login',
    taskStartTime: new Date(req.session.loginStart).toISOString(),
    taskEndTime: new Date().toISOString(), errorCount: 0,
    navigationSteps: ['login', 'verify-totp', 'protected'], authMethod: 'password', startedWith: getStartedWith() });
  res.redirect('/protected');
});

app.get('/recover', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'recover.html'));
});
app.post('/recover', (req, res) => {
  const participantId = 'P-' + Date.now();
  const startedWith = getStartedWith();
  logger.log({ participantId, appName: 'app-a', taskName: 'password-recovery',
    taskStartTime: new Date().toISOString(), taskEndTime: new Date().toISOString(),
    errorCount: 0, navigationSteps: ['recover'], authMethod: 'password', startedWith });
  renderRecoveryPage(res, { message: 'If an account exists, a reset link has been sent.' });
});

app.get('/protected', requireAuth, (req, res) => {
  const start = Date.now();
  const startedWith = getStartedWith();
  logger.log({
    participantId: req.session.participantId || 'P-' + Date.now(),
    appName: 'app-a',
    taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(),
    taskEndTime: new Date().toISOString(),
    errorCount: 0,
    navigationSteps: ['protected'],
    authMethod: 'password',
    startedWith
  });
  renderProtectedPage(res, req.session.username || req.session.userId);
});

app.get('/dashboard', requireAuth, (req, res) => {
  logProtectedNavigation(req, 'dashboard', Date.now());
  res.redirect('/protected');
});

app.get('/transactions', requireAuth, (req, res) => {
  logProtectedNavigation(req, 'transactions', Date.now());
  renderDashboardView(res, req.session.username || req.session.userId, 'transactions.html', 'Transactions', 'Review recent account activity and upcoming payments.');
});

app.get('/settings', requireAuth, (req, res) => {
  logProtectedNavigation(req, 'settings', Date.now());
  renderDashboardView(res, req.session.username || req.session.userId, 'settings.html', 'Account Settings', 'Manage your saved preferences and security details.');
});

app.get('/transfer', requireAuth, (req, res) => {
  logProtectedNavigation(req, 'transfer', Date.now());
  renderDashboardView(res, req.session.username || req.session.userId, 'transfer.html', 'Transfer Money', 'Move money between your accounts in just a few steps.');
});

app.get('/pay-bill', requireAuth, (req, res) => {
  logProtectedNavigation(req, 'pay-bill', Date.now());
  renderDashboardView(res, req.session.username || req.session.userId, 'pay-bill.html', 'Pay a Bill', 'Schedule a bill payment with your preferred provider.');
});

app.get('/reauth', requireAuth, (req, res) => {
  renderReauthPage(res, { next: req.session.pendingReauthNext || '/protected' });
});

app.post('/reauth', requireAuth, (req, res) => {
  const start = Date.now();
  const { token, next } = req.body;
  const nextUrl = next && next.startsWith('/') ? next : '/protected';
  const user = users[req.session.userId];
  const verified = speakeasy.totp.verify({
    secret: user.totpSecret, encoding: 'base32', token, window: 1
  });
  if (!verified) {
    logger.log({ participantId: req.session.participantId, appName: 'app-a', taskName: 'protected-page',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(), errorCount: 1,
      navigationSteps: ['reauth'], authMethod: 'password', startedWith: getStartedWith() });
    return renderReauthPage(res, { error: 'Invalid authentication code.', next: nextUrl });
  }
  req.session.reauthAt = Date.now();
  req.session.pendingReauthNext = null;
  logger.log({ participantId: req.session.participantId, appName: 'app-a', taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(), errorCount: 0,
    navigationSteps: ['reauth'], authMethod: 'password', startedWith: getStartedWith() });
  res.redirect(nextUrl);
});

app.post('/transfer', requireAuth, requireFreshReauth, (req, res) => {
  const start = Date.now();
  logger.log({ participantId: req.session.participantId, appName: 'app-a', taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(), errorCount: 0,
    navigationSteps: ['transfer', 'transfer-complete'], authMethod: 'password', startedWith: getStartedWith() });
  renderConfirmationPage(res, { title: 'Transfer Money', message: 'Your transfer of £150.00 to Savings Account has been completed.' });
});

app.post('/pay-bill', requireAuth, requireFreshReauth, (req, res) => {
  const start = Date.now();
  logger.log({ participantId: req.session.participantId, appName: 'app-a', taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(), errorCount: 0,
    navigationSteps: ['pay-bill', 'pay-bill-complete'], authMethod: 'password', startedWith: getStartedWith() });
  renderConfirmationPage(res, { title: 'Pay a Bill', message: 'Your payment of £84.33 to Electricity Provider has been submitted.' });
});

app.get('/statement', requireAuth, (req, res) => {
  logProtectedNavigation(req, 'statement', Date.now());
  res.setHeader('Content-Disposition', 'attachment; filename="norbank-statement.pdf"');
  res.type('application/pdf');
  res.send('%PDF-1.4\n% Fake statement download for study prototype');
});

app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/login'); });
app.get('/', (req, res) => res.redirect('/register'));
app.listen(PORT, () => console.log(`✅ App A running → http://localhost:${PORT}`));
