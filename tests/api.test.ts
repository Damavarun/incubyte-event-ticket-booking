import assert from 'node:assert/strict';
import { once } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';

test('registration creates a customer without returning a password', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const body = JSON.stringify({ email: 'buyer@example.test', password: 'ticket-pass-2026', role: 'admin' });
  const request = new IncomingMessage(new Socket());
  request.method = 'POST';
  request.url = '/api/auth/register';
  request.headers = { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) };
  request.push(body);
  request.push(null);

  const wire = new PassThrough();
  const chunks: Buffer[] = [];
  wire.on('data', (chunk: Buffer) => chunks.push(chunk));
  const response = new ServerResponse(request);
  response.assignSocket(wire as unknown as Socket);
  const finished = once(response, 'finish');
  createApp(db)(request, response);
  await finished;

  assert.equal(response.statusCode, 201);
  const rawResponse = Buffer.concat(chunks).toString();
  const payload = rawResponse.slice(rawResponse.indexOf('\r\n\r\n') + 4);
  assert.deepEqual(JSON.parse(payload), { id: 1, email: 'buyer@example.test', role: 'customer' });
});
