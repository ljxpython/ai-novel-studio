import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createStudioAuth } from '../../.agents/skills/chinese-novelist/scripts/visual/studio-auth.mjs';

function mockReq({ method = 'GET', headers = {}, body = '' } = {}) {
  const stream = Readable.from(body ? [Buffer.from(body)] : []);
  stream.method = method;
  stream.headers = headers;
  stream.socket = { remoteAddress: '10.0.0.1' };
  return stream;
}

function mockRes() {
  return {
    status: null,
    headers: {},
    body: '',
    writeHead(status, headers = {}) {
      this.status = status;
      this.headers = headers;
    },
    end(chunk = '') {
      this.body += chunk;
    },
  };
}

test('studio auth stays disabled when STUDIO_AUTH_PASS is empty', async () => {
  const auth = createStudioAuth({ user: 'admin', pass: '' });
  assert.equal(auth.enabled, false);
  const res = mockRes();
  assert.equal(await auth.handle(mockReq(), res, '/'), false);
});

test('studio auth redirects HTML to /login and returns 401 for API', async () => {
  const auth = createStudioAuth({ user: 'admin', pass: 'S3cret-Test-Key!' });
  assert.equal(auth.enabled, true);

  const pageRes = mockRes();
  assert.equal(await auth.handle(mockReq(), pageRes, '/'), true);
  assert.equal(pageRes.status, 302);
  assert.equal(pageRes.headers.Location, '/login');

  const apiRes = mockRes();
  assert.equal(await auth.handle(mockReq(), apiRes, '/api/projects'), true);
  assert.equal(apiRes.status, 401);

  const loginRes = mockRes();
  assert.equal(await auth.handle(mockReq(), loginRes, '/login'), true);
  assert.equal(loginRes.status, 200);
  assert.match(loginRes.body, /小说书房/);
  assert.doesNotMatch(loginRes.body, /S3cret-Test-Key!/);
});

test('studio auth validates credentials, issues HttpOnly cookie, and rate-limits failures', async () => {
  const auth = createStudioAuth({ user: 'admin', pass: 'S3cret-Test-Key!' });

  const badRes = mockRes();
  const badReq = mockReq({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'wrong' }),
  });
  await auth.handle(badReq, badRes, '/api/auth/login');
  assert.equal(badRes.status, 401);

  const okRes = mockRes();
  const okReq = mockReq({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'S3cret-Test-Key!' }),
  });
  await auth.handle(okReq, okRes, '/api/auth/login');
  assert.equal(okRes.status, 200);
  const cookie = okRes.headers['Set-Cookie'];
  assert.match(cookie, /^ans_session=/);
  assert.match(cookie, /HttpOnly/);

  const authedRes = mockRes();
  const authedReq = mockReq({ headers: { cookie: cookie.split(';')[0] } });
  assert.equal(await auth.handle(authedReq, authedRes, '/api/projects'), false);

  // Trigger rate limit on repeated failures (successful login above cleared prior count)
  for (let i = 0; i < 4; i++) {
    const r = mockRes();
    await auth.handle(
      mockReq({ method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"username":"admin","password":"x"}' }),
      r,
      '/api/auth/login',
    );
    assert.equal(r.status, 401);
  }
  const fifth = mockRes();
  await auth.handle(
    mockReq({ method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"username":"admin","password":"x"}' }),
    fifth,
    '/api/auth/login',
  );
  assert.equal(fifth.status, 429);
});
