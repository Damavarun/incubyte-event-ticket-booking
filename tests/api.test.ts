import assert from 'node:assert/strict';
import { once } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';

async function postJson(app: ReturnType<typeof createApp>, path: string, data: object) {
  const body = JSON.stringify(data);
  const request = new IncomingMessage(new Socket());
  request.method = 'POST';
  request.url = path;
  request.headers = { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) };
  request.push(body);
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
  const response = await postJson(createApp(db), '/api/auth/register', { ...credentials, role: 'admin' });

  assert.equal(response.status, 201);
  assert.deepEqual(response.body, { id: 1, email: credentials.email, role: 'customer' });
});

test('login returns a token and public account fields for valid credentials', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db);
  assert.equal((await postJson(app, '/api/auth/register', credentials)).status, 201);

  const response = await postJson(app, '/api/auth/login', credentials);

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
  assert.equal((await postJson(app, '/api/auth/register', credentials)).status, 201);

  const wrongPassword = await postJson(app, '/api/auth/login', { ...credentials, password: 'wrong-password' });
  const unknownEmail = await postJson(app, '/api/auth/login', { ...credentials, email: 'unknown@example.test' });

  assert.deepEqual([wrongPassword.status, unknownEmail.status], [401, 401]);
  assert.deepEqual(wrongPassword.body, { error: 'Invalid email or password.' });
  assert.deepEqual(unknownEmail.body, wrongPassword.body);
});
