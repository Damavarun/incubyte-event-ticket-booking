import assert from 'node:assert/strict';
import { once } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';

async function requestJson(app: ReturnType<typeof createApp>, path: string, data?: object, authorization?: string, method?: string) {
  const request = new IncomingMessage(new Socket());
  request.method = method ?? (data === undefined ? 'GET' : 'POST');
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

const eventDetails = {
  code: 'JAZZ-001',
  name: 'Evening Jazz',
  venue: 'City Hall',
  category: 'Music',
  startsAt: '2030-06-15T18:00:00.000Z',
  priceCents: 2500,
  availableSeats: 40,
};

async function signInForEventTest(
  app: ReturnType<typeof createApp>,
  db: DatabaseSync,
  role: 'admin' | 'customer',
) {
  assert.equal((await requestJson(app, '/api/auth/register', credentials)).status, 201);
  if (role === 'admin') {
    // Provision the test admin directly so public signup still creates only customers.
    db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(credentials.email);
  }
  const login = await requestJson(app, '/api/auth/login', credentials);
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, role);
  assert.ok(login.body.token);
  return `Bearer ${login.body.token}`;
}

test('an admin can create an event and its details are saved in SQLite', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse('2030-06-01T00:00:00Z'));
  const authorization = await signInForEventTest(app, db, 'admin');

  const response = await requestJson(app, '/api/events', eventDetails, authorization);

  assert.equal(response.status, 201);
  const { id } = response.body;
  assert.ok(Number.isInteger(id) && id > 0);
  assert.deepEqual(response.body, { id, ...eventDetails });
  const saved = db.prepare(`
    SELECT id, code, name, venue, category, starts_at AS startsAt,
           price_cents AS priceCents, available_seats AS availableSeats
    FROM events WHERE id = ?
  `).get(id);
  assert.ok(saved);
  assert.deepEqual({ ...saved }, { id, ...eventDetails });
});

test('a signed-in customer receives 403 when creating an event', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse('2030-06-01T00:00:00Z'));
  const authorization = await signInForEventTest(app, db, 'customer');

  const response = await requestJson(app, '/api/events', eventDetails, authorization);

  assert.equal(response.status, 403);
});

test('a request without a token receives 401 when creating an event', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse('2030-06-01T00:00:00Z'));

  const response = await requestJson(app, '/api/events', eventDetails);

  assert.equal(response.status, 401);
});

for (const path of ['/api/events', '/api/events/search']) {
  test(`GET ${path} requires a valid bearer token`, async (t) => {
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    const app = createApp(db);
    const missing = await requestJson(app, path);
    const invalid = await requestJson(app, path, undefined, 'Bearer invalid');

    assert.deepEqual([missing.status, invalid.status], [401, 401]);
  });
}

const listingClock = '2030-06-01T00:00:00.000Z';
const upcomingFixtures = [
  eventDetails,
  { ...eventDetails, code: 'OTHER-NAME', name: 'Evening Blues' },
  { ...eventDetails, code: 'OTHER-VENUE', venue: 'Riverside Theater' },
  { ...eventDetails, code: 'OTHER-CATEGORY', category: 'Theater' },
  { ...eventDetails, code: 'EARLIER', startsAt: '2030-06-10T18:00:00.000Z' },
  { ...eventDetails, code: 'LATER', startsAt: '2030-06-20T18:00:00.000Z' },
  { ...eventDetails, code: 'CHEAPER', priceCents: 2400 },
  { ...eventDetails, code: 'PRICIER', priceCents: 2600 },
];

function seedEventListings(db: DatabaseSync) {
  const insert = db.prepare(`
    INSERT INTO events (code, name, venue, category, starts_at, price_cents, available_seats)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const events = [
    ...upcomingFixtures,
    { ...eventDetails, code: 'PAST', startsAt: '2030-05-31T18:00:00.000Z' },
    { ...eventDetails, code: 'STARTING-NOW', startsAt: listingClock },
  ];
  for (const event of events) {
    insert.run(event.code, event.name, event.venue, event.category, event.startsAt, event.priceCents, event.availableSeats);
  }
}

test('GET /api/events lists upcoming events and excludes past and already-starting events', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const authorization = await signInForEventTest(app, db, 'customer');

  const response = await requestJson(app, '/api/events', undefined, authorization);

  assert.equal(response.status, 200);
  const expected = upcomingFixtures.map((event, index) => ({ id: index + 1, ...event }));
  assert.deepEqual(response.body.sort((a, b) => a.id - b.id), expected);
});

const dateRange = { from: eventDetails.startsAt, to: eventDetails.startsAt };
const priceRange = { minPrice: '25', maxPrice: '25' };
const combinedFilters = { name: 'Jazz', venue: 'City Hall', category: 'Music', ...dateRange, ...priceRange };
const searchCases = [
  { label: 'name', filters: { name: 'Jazz' }, excluded: ['OTHER-NAME'] },
  { label: 'venue', filters: { venue: 'City Hall' }, excluded: ['OTHER-VENUE'] },
  { label: 'category', filters: { category: 'Music' }, excluded: ['OTHER-CATEGORY'] },
  { label: 'inclusive date range', filters: dateRange, excluded: ['EARLIER', 'LATER'] },
  { label: 'inclusive price range', filters: priceRange, excluded: ['CHEAPER', 'PRICIER'] },
  { label: 'all filters together', filters: combinedFilters, excluded: upcomingFixtures.slice(1).map((event) => event.code) },
];

test('GET /api/events/search filters upcoming events', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const authorization = await signInForEventTest(app, db, 'customer');

  for (const { label, filters, excluded } of searchCases) {
    await t.test(label, async () => {
      const query = new URLSearchParams(Object.entries(filters));
      const response = await requestJson(app, `/api/events/search?${query}`, undefined, authorization);

      assert.equal(response.status, 200);
      const expected = upcomingFixtures.filter((event) => !excluded.includes(event.code)).map((event) => event.code);
      assert.deepEqual(response.body.map((event) => event.code).sort(), expected.sort());
    });
  }
});

test('admins can update event details, add seats and delete an unbooked event', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  const admin = await signInForEventTest(app, db, 'admin');
  const event = (await requestJson(app, '/api/events', eventDetails, admin)).body;
  const url = '/api/events/' + event.id;
  const edited = await requestJson(app, url, { ...eventDetails, name: 'Renamed', availableSeats: 0 }, admin, 'PUT');
  assert.equal(edited.status, 200);
  assert.equal(edited.body.name, 'Renamed');
  assert.equal(edited.body.availableSeats, eventDetails.availableSeats);
  const stock = await requestJson(app, url + '/add-seats', { seats: 2 }, admin);
  assert.equal(stock.status, 200);
  assert.equal(stock.body.availableSeats, eventDetails.availableSeats + 2);
  assert.equal((await requestJson(app, url, undefined, admin, 'DELETE')).status, 204);
  assert.equal((await requestJson(app, '/api/events/manage', undefined, admin)).body.length, 0);
});

test('booking uses purchase price and cancellation refunds seats exactly once', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const customer = await signInForEventTest(app, db, 'customer');
  const booked = await requestJson(app, '/api/events/1/book', { tickets: 2 }, customer);
  assert.equal(booked.status, 201);
  assert.equal(booked.body.totalPriceCents, 2 * eventDetails.priceCents);
  db.exec('UPDATE events SET price_cents = 999 WHERE id = 1');
  assert.equal((await requestJson(app, '/api/bookings/me', undefined, customer)).body[0].totalPriceCents, booked.body.totalPriceCents);
  const cancel = '/api/bookings/' + booked.body.id + '/cancel';
  assert.equal((await requestJson(app, cancel, {}, customer)).status, 200);
  assert.equal((await requestJson(app, cancel, {}, customer)).status, 409);
  assert.equal(db.prepare('SELECT available_seats AS seats FROM events WHERE id = 1').get()?.seats, eventDetails.availableSeats);
});