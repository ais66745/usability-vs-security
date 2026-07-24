#!/usr/bin/env node
const BASE_A = 'http://127.0.0.1:3001';
const BASE_B = 'http://127.0.0.1:3002';

const state = {
  appA: { cookies: '' },
  appB: { cookies: '' }
};

function makeHeaders(baseKey, extra = {}) {
  const headers = { ...(extra.headers || {}) };
  if (state[baseKey].cookies) headers.Cookie = state[baseKey].cookies;
  return headers;
}

function parseCookies(setCookieHeader) {
  if (!setCookieHeader) return '';
  const parts = setCookieHeader.split(',');
  const cookie = parts.find((part) => part.includes('connect.sid=')) || parts[0];
  return cookie.split(';')[0];
}

async function request(baseKey, path, options = {}) {
  const base = baseKey === 'appA' ? BASE_A : BASE_B;
  const headers = makeHeaders(baseKey, options);
  const res = await fetch(`${base}${path}`, {
    method: options.method || 'GET',
    headers,
    redirect: options.redirect || 'manual',
    body: options.body,
  });

  const text = await res.text();
  const setCookieHeader = res.headers.get('set-cookie');
  if (setCookieHeader) {
    const cookieValue = parseCookies(setCookieHeader);
    if (cookieValue) state[baseKey].cookies = cookieValue;
  }
  return { res, text };
}

function postForm(baseKey, path, data) {
  const body = new URLSearchParams(data).toString();
  return request(baseKey, path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
}

async function runAppATests() {
  const checks = [];

  async function addCheck(name, fn) {
    try {
      const result = await fn();
      checks.push({ name, passed: result });
    } catch (error) {
      checks.push({ name, passed: false, detail: String(error) });
    }
  }

  await addCheck('App A - Registration rejects passwords under 12 chars', async () => {
    const username = `a-short-${Date.now()}`;
    const { res, text } = await postForm('appA', '/register', { username, password: 'Short1!' });
    return res.status === 200 && text.includes('Password must be at least 12 characters.');
  });

  await addCheck('App A - Registration rejects passwords without uppercase', async () => {
    const username = `a-noupper-${Date.now()}`;
    const { res, text } = await postForm('appA', '/register', { username, password: 'lowercase123!' });
    return res.status === 200 && text.includes('Password must include an uppercase letter.');
  });

  await addCheck('App A - Registration rejects passwords without numbers', async () => {
    const username = `a-nonumber-${Date.now()}`;
    const { res, text } = await postForm('appA', '/register', { username, password: 'NoNumber!' });
    return res.status === 200 && text.includes('Password must include a number.');
  });

  await addCheck('App A - Registration rejects passwords without special chars', async () => {
    const username = `a-nospecial-${Date.now()}`;
    const { res, text } = await postForm('appA', '/register', { username, password: 'NoSpecial123' });
    return res.status === 200 && text.includes('Password must include a special character.');
  });

  await addCheck('App A - Valid registration succeeds and shows QR code', async () => {
    const username = `a-valid-${Date.now()}`;
    const { res, text } = await postForm('appA', '/register', { username, password: 'StrongPassword12!' });
    return res.status === 200 && text.includes('Set Up Two-Factor Authentication') && text.includes('qr-code');
  });

  await addCheck('App A - Login with wrong password shows error', async () => {
    const username = `a-login-${Date.now()}`;
    await postForm('appA', '/register', { username, password: 'StrongPassword12!' });
    const { res, text } = await postForm('appA', '/login', { username, password: 'WrongPassword1!' });
    return res.status === 200 && text.includes('Authentication failed.');
  });

  await addCheck('App A - TOTP page appears after correct password', async () => {
    const username = `a-totp-${Date.now()}`;
    await postForm('appA', '/register', { username, password: 'StrongPassword12!' });
    const loginRes = await postForm('appA', '/login', { username, password: 'StrongPassword12!' });
    const verifyRes = await request('appA', '/verify-totp');
    return loginRes.res.status === 302 && loginRes.res.headers.get('location') === '/verify-totp' && verifyRes.res.status === 200 && verifyRes.text.includes('Two-Factor Authentication');
  });

  await addCheck('App A - Session expires after 5 minutes', async () => {
    const username = `a-session-${Date.now()}`;
    await postForm('appA', '/register', { username, password: 'StrongPassword12!' });
    const { res } = await postForm('appA', '/login', { username, password: 'StrongPassword12!' });
    const cookieHeader = res.headers.get('set-cookie') || '';
    return cookieHeader.includes('Expires=') || cookieHeader.includes('Max-Age=300') || cookieHeader.includes('max-age=300');
  });

  await addCheck('App A - Recovery flow works', async () => {
    const username = `a-recover-${Date.now()}`;
    const { res, text } = await postForm('appA', '/recover', { username });
    return res.status === 200 && text.includes('If an account exists, a reset link has been sent.');
  });

  await addCheck('App A - Protected page requires authentication', async () => {
    const { res } = await request('appA', '/protected');
    return res.status === 302 && res.headers.get('location') === '/login';
  });

  return checks;
}

async function runAppBTests() {
  const checks = [];

  async function addCheck(name, fn) {
    try {
      const result = await fn();
      checks.push({ name, passed: result });
    } catch (error) {
      checks.push({ name, passed: false, detail: String(error) });
    }
  }

  await addCheck('App B - Registration accepts 8-char password', async () => {
    const username = `b-pass-${Date.now()}`;
    const { res, text } = await postForm('appB', '/register', { username, authMethod: 'password', password: 'Pass1234' });
    return res.status === 200 && text.includes('Account created successfully');
  });

  await addCheck('App B - Registration accepts 4-word passphrase', async () => {
    const username = `b-passphrase-${Date.now()}`;
    const { res, text } = await postForm('appB', '/register', { username, authMethod: 'passphrase', passphrase: 'sunny dog runs fast' });
    return res.status === 200 && text.includes('Account created successfully');
  });

  await addCheck('App B - Registration accepts 4-image graphical sequence', async () => {
    const username = `b-graph-${Date.now()}`;
    const { res, text } = await postForm('appB', '/register', { username, authMethod: 'graphical', graphical: 'cat,dog,sun,moon' });
    return res.status === 200 && text.includes('Account created successfully');
  });

  await addCheck('App B - Login works for password method', async () => {
    const username = `b-login-pass-${Date.now()}`;
    await postForm('appB', '/register', { username, authMethod: 'password', password: 'Pass1234' });
    const { res } = await postForm('appB', '/login', { username, authMethod: 'password', password: 'Pass1234' });
    return res.status === 302 && res.headers.get('location') === '/protected';
  });

  await addCheck('App B - Login works for passphrase method', async () => {
    const username = `b-login-phrase-${Date.now()}`;
    await postForm('appB', '/register', { username, authMethod: 'passphrase', passphrase: 'sunny dog runs fast' });
    const { res } = await postForm('appB', '/login', { username, authMethod: 'passphrase', passphrase: 'sunny dog runs fast' });
    return res.status === 302 && res.headers.get('location') === '/protected';
  });

  await addCheck('App B - Login works for graphical method', async () => {
    const username = `b-login-graph-${Date.now()}`;
    await postForm('appB', '/register', { username, authMethod: 'graphical', graphical: 'cat,dog,sun,moon' });
    const { res } = await postForm('appB', '/login', { username, authMethod: 'graphical', graphical: 'cat,dog,sun,moon' });
    return res.status === 302 && res.headers.get('location') === '/protected';
  });

  await addCheck('App B - Error messages are clear and specific', async () => {
    const username = `b-error-${Date.now()}`;
    await postForm('appB', '/register', { username, authMethod: 'password', password: 'Pass1234' });
    const { res, text } = await postForm('appB', '/login', { username, authMethod: 'password', password: 'WrongPassword' });
    return res.status === 200 && text.includes('did not match your account');
  });

  await addCheck('App B - Recovery link always visible', async () => {
    const { res, text } = await request('appB', '/login');
    return res.status === 200 && text.includes('Forgotten your login details? Get help here');
  });

  await addCheck('App B - Recovery flow works', async () => {
    const username = `b-recover-${Date.now()}`;
    const { res, text } = await postForm('appB', '/recover', { username });
    return res.status === 200 && text.includes('Check your email for a recovery link');
  });

  await addCheck('App B - Protected page requires authentication', async () => {
    const res = await fetch(`${BASE_B}/protected`, { redirect: 'manual' });
    return res.status === 302 && (res.headers.get('location') || '').includes('/login');
  });

  return checks;
}

async function main() {
  console.log('Running study verification checklist...');
  const appAChecks = await runAppATests();
  const appBChecks = await runAppBTests();

  for (const check of appAChecks) {
    console.log(`${check.passed ? 'PASS' : 'FAIL'} ${check.name}`);
  }
  for (const check of appBChecks) {
    console.log(`${check.passed ? 'PASS' : 'FAIL'} ${check.name}`);
  }
}

main().catch((error) => {
  console.error('Checklist failed to run:', error);
  process.exit(1);
});
