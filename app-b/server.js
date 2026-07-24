const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const logger = require('../shared/logger');

const app = express();
const PORT = 3002;
const users = {};
let sessionCount = 0;

function getStartedWith() {
  return sessionCount % 2 === 0 ? 'app-a-first' : 'app-b-first';
}

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: 'app-b-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 60 * 60 * 1000 }
}));

function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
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

function renderRegisterPage(res, { errors = [], success = '', username = '', authMethod = 'password' } = {}) {
  const errorMarkup = errors.length
    ? `<ul class="error-list">${errors.map((message) => `<li>${escapeHtml(message)}</li>`).join('')}</ul>`
    : '';
  const successMarkup = success
    ? `<div class="status-banner success">${escapeHtml(success)}</div>`
    : '';
  const activePanels = authMethod === 'passphrase' ? 'active' : authMethod === 'graphical' ? 'active' : 'active';
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Register - App B</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          <div class="progress-row">
            <span class="progress-pill">Step 1 of 2</span>
            <span class="progress-text">Create your account</span>
          </div>
          <h2>Create Account</h2>
          ${successMarkup}
          ${errorMarkup}
          <form method="POST" action="/register">
            <label for="username">Username</label>
            <input id="username" type="text" name="username" value="${escapeHtml(username)}" required>

            <label>Choose how you want to sign in</label>
            <div class="auth-options">
              <label><input type="radio" name="authMethod" value="password" ${authMethod === 'password' ? 'checked' : ''} onchange="switchMethod(this.value)"> Password</label>
              <label><input type="radio" name="authMethod" value="passphrase" ${authMethod === 'passphrase' ? 'checked' : ''} onchange="switchMethod(this.value)"> Passphrase</label>
              <label><input type="radio" name="authMethod" value="graphical" ${authMethod === 'graphical' ? 'checked' : ''} onchange="switchMethod(this.value)"> Pictures</label>
            </div>

            <div id="panel-password" class="method-panel ${authMethod === 'password' ? 'active' : ''}">
              <label for="password">Password</label>
              <input id="password" type="password" name="password" placeholder="At least 8 characters">
              <p class="hint">Use any password with at least 8 characters.</p>
            </div>

            <div id="panel-passphrase" class="method-panel ${authMethod === 'passphrase' ? 'active' : ''}">
              <label for="passphrase">Passphrase</label>
              <input id="passphrase" type="text" name="passphrase" placeholder="sunny dog runs fast">
              <p class="hint">Use at least 4 words, separated by spaces.</p>
            </div>

            <div id="panel-graphical" class="method-panel ${authMethod === 'graphical' ? 'active' : ''}">
              <label>Pick 4 or more images in the order you want</label>
              <div class="image-grid" id="imageGrid"></div>
              <p class="sequence-display" id="seqDisplay">No images selected yet.</p>
              <input type="hidden" name="graphical" id="graphicalInput">
              <button type="button" class="btn btn-secondary" onclick="clearGraphical()">Clear</button>
            </div>

            <button type="submit" class="btn">Create account</button>
          </form>

          <div class="links">
            Already have an account? <a href="/login">Sign in</a>
          </div>
        </div>

        <script>
          const images = [
            { id: 'cat', e: '🐱' },
            { id: 'dog', e: '🐶' },
            { id: 'sun', e: '☀️' },
            { id: 'moon', e: '🌙' },
            { id: 'tree', e: '🌳' },
            { id: 'car', e: '🚗' },
            { id: 'house', e: '🏠' },
            { id: 'book', e: '📚' },
            { id: 'star', e: '⭐' },
            { id: 'fish', e: '🐟' },
            { id: 'apple', e: '🍎' },
            { id: 'bike', e: '🚲' }
          ];
          let seq = [];
          const grid = document.getElementById('imageGrid');
          if (grid) {
            images.forEach((img) => {
              const tile = document.createElement('div');
              tile.className = 'image-tile';
              tile.textContent = img.e;
              tile.onclick = () => {
                const index = seq.indexOf(img.id);
                if (index > -1) {
                  seq.splice(index, 1);
                } else {
                  seq.push(img.id);
                }
                tile.classList.toggle('active', seq.includes(img.id));
                document.getElementById('graphicalInput').value = seq.join(',');
                document.getElementById('seqDisplay').textContent = seq.length
                  ? 'Selected: ' + seq.map((id) => images.find((item) => item.id === id).e).join(' → ')
                  : 'No images selected yet.';
              };
              grid.appendChild(tile);
            });
          }

          function clearGraphical() {
            seq = [];
            document.getElementById('graphicalInput').value = '';
            document.getElementById('seqDisplay').textContent = 'No images selected yet.';
            grid.querySelectorAll('.image-tile').forEach((tile) => tile.classList.remove('active'));
          }

          function switchMethod(value) {
            document.querySelectorAll('.method-panel').forEach((panel) => panel.classList.remove('active'));
            document.getElementById('panel-' + value).classList.add('active');
          }
        </script>
      </body>
    </html>`);
}

function renderLoginPage(res, { error = '', success = '', username = '' } = {}) {
  const errorMarkup = error ? `<div class="status-banner error">${escapeHtml(error)}</div>` : '';
  const successMarkup = success ? `<div class="status-banner success">${escapeHtml(success)}</div>` : '';
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Login - App B</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          ${renderBrandMarkup('Use the credential you chose to continue.')}
          <div class="progress-row">
            <span class="progress-pill">Step 2 of 2</span>
            <span class="progress-text">Use the credential you chose</span>
          </div>
          <h2>Sign in</h2>
          ${successMarkup}
          ${errorMarkup}
          <form method="POST" action="/login">
            <label for="username">Username</label>
            <input id="username" type="text" name="username" value="${escapeHtml(username)}" required>

            <label>Choose the sign-in method you used</label>
            <div class="auth-options">
              <label><input type="radio" name="authMethod" value="password" checked onchange="switchMethod(this.value)"> Password</label>
              <label><input type="radio" name="authMethod" value="passphrase" onchange="switchMethod(this.value)"> Passphrase</label>
              <label><input type="radio" name="authMethod" value="graphical" onchange="switchMethod(this.value)"> Pictures</label>
            </div>

            <div id="panel-password" class="method-panel active">
              <label for="password">Password</label>
              <input id="password" type="password" name="password">
            </div>

            <div id="panel-passphrase" class="method-panel">
              <label for="passphrase">Passphrase</label>
              <input id="passphrase" type="text" name="passphrase">
            </div>

            <div id="panel-graphical" class="method-panel">
              <label>Pictures</label>
              <div class="image-grid" id="imageGrid"></div>
              <p class="sequence-display" id="seqDisplay"></p>
              <input type="hidden" name="graphical" id="graphicalInput">
            </div>

            <button type="submit" class="btn">Sign in</button>
          </form>

          <div class="links">
            <a href="/recover">Forgot password?</a> · <a href="/register">Create account</a>
          </div>
        </div>

        <script>
          const images = [
            { id: 'cat', e: '🐱' },
            { id: 'dog', e: '🐶' },
            { id: 'sun', e: '☀️' },
            { id: 'moon', e: '🌙' },
            { id: 'tree', e: '🌳' },
            { id: 'car', e: '🚗' },
            { id: 'house', e: '🏠' },
            { id: 'book', e: '📚' },
            { id: 'star', e: '⭐' },
            { id: 'fish', e: '🐟' },
            { id: 'apple', e: '🍎' },
            { id: 'bike', e: '🚲' }
          ];
          function shuffle(array) {
            const shuffled = array.slice();
            for (let i = shuffled.length - 1; i > 0; i -= 1) {
              const j = Math.floor(Math.random() * (i + 1));
              [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            return shuffled;
          }

          let seq = [];
          const grid = document.getElementById('imageGrid');
          if (grid) {
            shuffle(images).forEach((img) => {
              const tile = document.createElement('div');
              tile.className = 'image-tile';
              tile.textContent = img.e;
              tile.onclick = () => {
                const index = seq.indexOf(img.id);
                if (index > -1) {
                  seq.splice(index, 1);
                } else {
                  seq.push(img.id);
                }
                tile.classList.toggle('active', seq.includes(img.id));
                document.getElementById('graphicalInput').value = seq.join(',');
                document.getElementById('seqDisplay').textContent = seq.length
                  ? 'Selected: ' + seq.map((id) => images.find((item) => item.id === id).e).join(' → ')
                  : '';
              };
              grid.appendChild(tile);
            });
          }

          function switchMethod(value) {
            document.querySelectorAll('.method-panel').forEach((panel) => panel.classList.remove('active'));
            document.getElementById('panel-' + value).classList.add('active');
          }
        </script>
      </body>
    </html>`);
}

function renderRecoverPage(res, { error = '', success = '' } = {}) {
  const errorMarkup = error ? `<div class="status-banner error">${escapeHtml(error)}</div>` : '';
  const successMarkup = success ? `<div class="status-banner success">${escapeHtml(success)}</div>` : '';
  res.send(`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Recover - App B</title>
        <link rel="stylesheet" href="/style.css">
      </head>
      <body>
        <div class="container">
          ${renderBrandMarkup("Let's get you back in.")}
          <h2>Let's get you back in</h2>
          ${successMarkup}
          ${errorMarkup}
          <p class="page-intro">Enter your username below and we'll send you a link to reset your login details.</p>
          <form method="POST" action="/recover">
            <label for="username">Username</label>
            <input id="username" type="text" name="username" placeholder="Your username" required>
            <button type="submit" class="btn">Send recovery link</button>
          </form>
          <div class="links"><a href="/login">Back to sign in</a></div>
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
    .replace('{{APP_LABEL}}', 'Application B — Heuristic Compliant');
  res.send(html);
}

function renderDashboardView(res, username, viewFile, title, intro) {
  const templatePath = path.join(__dirname, 'views', viewFile);
  const template = fs.readFileSync(templatePath, 'utf8');
  const html = template
    .replace(/{{USERNAME}}/g, escapeHtml(username || 'there'))
    .replace('{{DATE}}', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
    .replace(/{{APP_LABEL}}/g, 'Application B — Heuristic Compliant')
    .replace(/{{PAGE_TITLE}}/g, escapeHtml(title))
    .replace(/{{PAGE_INTRO}}/g, escapeHtml(intro));
  res.send(html);
}

function renderConfirmationPage(res, { title, message }) {
  const templatePath = path.join(__dirname, 'views', 'confirmation.html');
  const template = fs.readFileSync(templatePath, 'utf8');
  const html = template
    .replace(/{{APP_LABEL}}/g, 'Application B — Heuristic Compliant')
    .replace(/{{PAGE_TITLE}}/g, escapeHtml(title))
    .replace('{{MESSAGE}}', escapeHtml(message));
  res.send(html);
}

function logProtectedNavigation(req, routeName, start = Date.now()) {
  logger.log({
    participantId: req.session.participantId || 'P-' + Date.now(),
    appName: 'app-b',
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
  const participantId = 'P-' + Date.now();
  const username = String(req.body.username || '').trim();
  const { authMethod, password, passphrase, graphical } = req.body;
  const userKey = getUserKey(username);
  let credential;
  const errors = [];

  if (!username || !username.trim()) {
    errors.push('Please enter a username.');
  }

  if (authMethod === 'password') {
    if (!password || password.length < 8) errors.push('Please use a password with at least 8 characters.');
    credential = password;
  } else if (authMethod === 'passphrase') {
    const words = (passphrase || '').trim().split(/\s+/).filter(Boolean);
    if (words.length < 4) errors.push('Please enter at least 4 words for your passphrase.');
    credential = passphrase;
  } else if (authMethod === 'graphical') {
    const selected = (graphical || '').split(',').filter(Boolean);
    if (selected.length < 4) errors.push('Please select at least 4 images for your graphical password.');
    credential = graphical;
  } else {
    errors.push('Please choose one sign-in method.');
  }

  if (users[userKey]) errors.push('That username is already in use. Please try another one.');

  if (errors.length > 0) {
    logger.log({ participantId, appName: 'app-b', taskName: 'registration',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
      errorCount: errors.length, navigationSteps: ['register'], authMethod: authMethod || 'unknown', startedWith });
    return renderRegisterPage(res, { errors, username, authMethod });
  }

  const hash = await bcrypt.hash(credential, 10);
  users[userKey] = { hash, authMethod, participantId };
  logger.log({ participantId, appName: 'app-b', taskName: 'registration',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
    errorCount: 0, navigationSteps: ['register', 'login'], authMethod, startedWith });
  renderRegisterPage(res, { success: 'Account created successfully. Continue to sign in.', username, authMethod });
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.post('/login', async (req, res) => {
  const start = Date.now();
  const startedWith = getStartedWith();
  const participantId = 'P-' + Date.now();
  const username = String(req.body.username || '').trim();
  const { authMethod, password, passphrase, graphical } = req.body;
  const userKey = getUserKey(username);
  const user = users[userKey];

  if (!user) {
    logger.log({ participantId, appName: 'app-b', taskName: 'login',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
      errorCount: 1, navigationSteps: ['login'], authMethod: authMethod || 'unknown', startedWith });
    return renderLoginPage(res, { error: 'We could not find an account with that username.', username });
  }

  const selectedMethod = authMethod || user.authMethod;
  if (selectedMethod !== user.authMethod) {
    logger.log({ participantId, appName: 'app-b', taskName: 'login',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
      errorCount: 1, navigationSteps: ['login'], authMethod: selectedMethod, startedWith });
    return renderLoginPage(res, { error: 'Please use the sign-in method you chose during registration.', username });
  }

  let credential;
  if (selectedMethod === 'password') {
    if (!password || password.length < 8) {
      logger.log({ participantId, appName: 'app-b', taskName: 'login',
        taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
        errorCount: 1, navigationSteps: ['login'], authMethod: selectedMethod, startedWith });
      return renderLoginPage(res, { error: 'Please enter your password.', username });
    }
    credential = password;
  } else if (selectedMethod === 'passphrase') {
    const words = (passphrase || '').trim().split(/\s+/).filter(Boolean);
    if (words.length < 4) {
      logger.log({ participantId, appName: 'app-b', taskName: 'login',
        taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
        errorCount: 1, navigationSteps: ['login'], authMethod: selectedMethod, startedWith });
      return renderLoginPage(res, { error: 'Please enter your passphrase with at least 4 words.', username });
    }
    credential = passphrase;
  } else {
    const selected = (graphical || '').split(',').filter(Boolean);
    if (selected.length < 4) {
      logger.log({ participantId, appName: 'app-b', taskName: 'login',
        taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
        errorCount: 1, navigationSteps: ['login'], authMethod: selectedMethod, startedWith });
      return renderLoginPage(res, { error: 'Please select at least 4 images.', username });
    }
    credential = graphical;
  }

  const match = await bcrypt.compare(credential || '', user.hash);
  if (!match) {
    logger.log({ participantId, appName: 'app-b', taskName: 'login',
      taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
      errorCount: 1, navigationSteps: ['login'], authMethod: selectedMethod, startedWith });
    return renderLoginPage(res, { error: 'The credential you entered did not match your account. Please try again.', username });
  }

  req.session.userId = userKey;
  req.session.username = username;
  req.session.participantId = participantId;
  req.session.authMethod = selectedMethod;
  logger.log({ participantId, appName: 'app-b', taskName: 'login',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(),
    errorCount: 0, navigationSteps: ['login', 'protected'], authMethod: selectedMethod, startedWith });
  res.redirect('/protected');
});

app.get('/recover', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'recover.html'));
});
app.post('/recover', (req, res) => {
  const participantId = 'P-' + Date.now();
  const startedWith = getStartedWith();
  logger.log({ participantId, appName: 'app-b', taskName: 'password-recovery',
    taskStartTime: new Date().toISOString(), taskEndTime: new Date().toISOString(),
    errorCount: 0, navigationSteps: ['recover'], authMethod: 'n/a', startedWith });
  renderRecoverPage(res, { success: 'Done! Check your email for a recovery link. It should arrive within a few minutes.' });
});

app.get('/protected', requireAuth, (req, res) => {
  const start = Date.now();
  const startedWith = getStartedWith();
  logger.log({
    participantId: req.session.participantId || 'P-' + Date.now(),
    appName: 'app-b',
    taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(),
    taskEndTime: new Date().toISOString(),
    errorCount: 0,
    navigationSteps: ['protected'],
    authMethod: req.session.authMethod || 'password',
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

app.post('/transfer', requireAuth, (req, res) => {
  const start = Date.now();
  logger.log({ participantId: req.session.participantId, appName: 'app-b', taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(), errorCount: 0,
    navigationSteps: ['transfer', 'transfer-complete'], authMethod: req.session.authMethod || 'password', startedWith: getStartedWith() });
  renderConfirmationPage(res, { title: 'Transfer Money', message: 'Your transfer of £150.00 to Savings Account has been completed.' });
});

app.post('/pay-bill', requireAuth, (req, res) => {
  const start = Date.now();
  logger.log({ participantId: req.session.participantId, appName: 'app-b', taskName: 'protected-page',
    taskStartTime: new Date(start).toISOString(), taskEndTime: new Date().toISOString(), errorCount: 0,
    navigationSteps: ['pay-bill', 'pay-bill-complete'], authMethod: req.session.authMethod || 'password', startedWith: getStartedWith() });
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
app.listen(PORT, () => console.log(`✅ App B running → http://localhost:${PORT}`));
