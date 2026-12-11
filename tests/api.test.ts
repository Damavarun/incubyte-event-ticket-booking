import assert from 'node:assert/strict';
import { once } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';

async function requestJson(app: ReturnType<typeof createApp>, path: string, data?: object, authorization?: string) {
  const request = new IncomingMessage(new Socket());
  request.method = data === undefined ? 'GET' : 'POST';
  request.url = path;
  if (data !== undefined) {
    const body = JSON.stringify(data);
    request.headers = { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) };
    request.push(body);
  }
  if (authorization) request.headers.authorization = authorization;
  request.push(null);

  const wire = new PassThrough();
  const chunks: Buffer[] = [];
  wire.on('data', (chunk: Buffer) => chunks.push(chunk));
  const response = new ServerResponse(request);
  response.assignSocket(wire as unknown as Socket);
  const finished = once(response, 'finish');
  app(request, response);
  await finished;

  const rawResponse = Buffer.concat(chunks).toString();
  const payload = rawResponse.slice(rawResponse.indexOf('\r\n\r\n') + 4);
  return {
    status: response.statusCode,
    body: String(response.getHeader('content-type')).startsWith('application/json')
      ? JSON.parse(payload)
      : payload,
  };
}

const credentials = { email: 'buyer@example.test', password: 'ticket-pass-2026' };

test('registration creates a customer without returning a password', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const response = await requestJson(createApp(db), '/api/auth/register', { ...credentials, role: 'admin' });

  assert.equal(response.status, 201);
  assert.deepEqual(response.body, { id: 1, email: credentials.email, role: 'customer' });
});

test('login returns a token and public account fields for valid credentials', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db);
  assert.equal((await requestJson(app, '/api/auth/register', credentials)).status, 201);

  const response = await requestJson(app, '/api/auth/login', credentials);

  assert.equal(response.status, 200);
  assert.equal(typeof response.body.token, 'string');
  assert.ok(response.body.token.length > 0);
  assert.deepEqual(response.body, {
    token: response.body.token,
    user: { id: 1, email: credentials.email, role: 'customer' },
  });
});

test('login returns the same generic 401 for a wrong password and an unknown email', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db);
  assert.equal((await requestJson(app, '/api/auth/register', credentials)).status, 201);

  const wrongPassword = await requestJson(app, '/api/auth/login', { ...credentials, password: 'wrong-password' });
  const unknownEmail = await requestJson(app, '/api/auth/login', { ...credentials, email: 'unknown@example.test' });

  assert.deepEqual([wrongPassword.status, unknownEmail.status], [401, 401]);
  assert.deepEqual(wrongPassword.body, { error: 'Invalid email or password.' });
  assert.deepEqual(unknownEmail.body, wrongPassword.body);
});

test('protected account route accepts a valid token and rejects missing, invalid, and expired tokens', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let now = 1000;
  const app = createApp(db, () => now);
  assert.equal((await requestJson(app, '/api/auth/register', credentials)).status, 201);
  const missing = await requestJson(app, '/api/auth/me');
  const invalid = await requestJson(app, '/api/auth/me', undefined, 'Bearer invalid');
  assert.equal(missing.status, 401);
  assert.equal(invalid.status, 401);

  const login = await requestJson(app, '/api/auth/login', credentials);
  assert.equal(login.status, 200);
  const authorization = `Bearer ${login.body.token}`;
  const valid = await requestJson(app, '/api/auth/me', undefined, authorization);
  assert.equal(valid.status, 200);
  assert.deepEqual(valid.body, { id: 1, email: credentials.email, role: 'customer' });

  now += 60 * 60 * 1000;
  const expired = await requestJson(app, '/api/auth/me', undefined, authorization);
  assert.equal(expired.status, 401);
});
