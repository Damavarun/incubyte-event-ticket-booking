import assert from 'node:assert/strict';
import { once } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';
import { manageEvents, seedDemoEvents } from '../src/events.ts';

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

test('demo seed adds four upcoming events exactly once', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  createApp(db);
  seedDemoEvents(db);
  seedDemoEvents(db);

  const events = manageEvents(db);
  assert.equal(events.length, 4);
  assert.deepEqual(events.map((event) => event.code), [
    'DEMO-JAZZ', 'DEMO-THEATRE', 'DEMO-TECH', 'DEMO-SPORT',
  ]);
  assert.ok(events.every((event) => Date.parse(String(event.startsAt)) > Date.parse('2026-12-13T00:00:00Z')));
});

async function signInForEventTest(
  app: ReturnType<typeof createApp>,
  db: DatabaseSync,
  role: 'admin' | 'customer',
  account = credentials,
) {
  assert.equal((await requestJson(app, '/api/auth/register', account)).status, 201);
  if (role === 'admin') {
    // Provision the test admin directly so public signup still creates only customers.
    db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(account.email);
  }
  const login = await requestJson(app, '/api/auth/login', account);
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

test('admin event writes reject duplicate normalized codes without changing either event', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  const admin = await signInForEventTest(app, db, 'admin');
  const first = await requestJson(app, '/api/events', eventDetails, admin);
  const second = await requestJson(app, '/api/events', { ...eventDetails, code: 'SECOND' }, admin);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const duplicate = { ...eventDetails, code: ` ${eventDetails.code.toLowerCase()} ` };
  const created = await requestJson(app, '/api/events', duplicate, admin);
  const updated = await requestJson(app, `/api/events/${second.body.id}`, duplicate, admin, 'PUT');
  for (const response of [created, updated]) {
    assert.equal(response.status, 409);
    assert.match(response.body.error, /code already exists/i);
  }
  const saved = await requestJson(app, '/api/events/manage', undefined, admin);
  assert.deepEqual(saved.body, [first.body, second.body]);
});

test('invalid quantities, overbooking and started events leave inventory and bookings unchanged', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const customer = await signInForEventTest(app, db, 'customer');
  for (const tickets of [0, -1, 1.5, '2', undefined]) {
    assert.equal((await requestJson(app, '/api/events/1/book', { tickets }, customer)).status, 400);
  }
  assert.equal((await requestJson(app, '/api/events/1/book', { tickets: eventDetails.availableSeats + 1 }, customer)).status, 409);
  const started = db.prepare("SELECT id FROM events WHERE code = 'STARTING-NOW'").get();
  assert.ok(started);
  assert.equal((await requestJson(app, `/api/events/${started.id}/book`, { tickets: 1 }, customer)).status, 409);
  assert.deepEqual((await requestJson(app, '/api/bookings/me', undefined, customer)).body, []);
  assert.deepEqual(db.prepare('SELECT DISTINCT available_seats AS seats FROM events').all().map((row) => row.seats),
    [eventDetails.availableSeats]);
});

test('only the owner can list or cancel their booking and cancellation closes at event start', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const start = Date.parse(eventDetails.startsAt);
  let now = start - 1000;
  const app = createApp(db, () => now);
  seedEventListings(db);
  const owner = await signInForEventTest(app, db, 'customer');
  const other = await signInForEventTest(app, db, 'customer', { ...credentials, email: 'other@example.test' });
  const booked = await requestJson(app, '/api/events/1/book', { tickets: 1 }, owner);
  assert.equal(booked.status, 201);
  const cancel = `/api/bookings/${booked.body.id}/cancel`;
  assert.deepEqual((await requestJson(app, '/api/bookings/me', undefined, other)).body, []);
  assert.equal((await requestJson(app, cancel, {}, other)).status, 404);
  now = start;
  assert.equal((await requestJson(app, cancel, {}, owner)).status, 409);
  const mine = await requestJson(app, '/api/bookings/me', undefined, owner);
  assert.equal(mine.body[0].status, 'confirmed');
  assert.equal(db.prepare('SELECT available_seats AS seats FROM events WHERE id = 1').get()?.seats, eventDetails.availableSeats - 1);
});

test('only one of two customer requests can book the final seat', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  db.exec('UPDATE events SET available_seats = 1 WHERE id = 1');
  const first = await signInForEventTest(app, db, 'customer');
  const second = await signInForEventTest(app, db, 'customer', { ...credentials, email: 'other@example.test' });
  const responses = await Promise.all([first, second].map((token) =>
    requestJson(app, '/api/events/1/book', { tickets: 1 }, token)));
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(db.prepare('SELECT available_seats AS seats FROM events WHERE id = 1').get()?.seats, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM bookings WHERE event_id = 1').get()?.count, 1);
});

test('malformed event fields are rejected on create and update without writing changes', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  const admin = await signInForEventTest(app, db, 'admin');
  const original = await requestJson(app, '/api/events', eventDetails, admin);
  assert.equal(original.status, 201);
  const path = `/api/events/${original.body.id}`;

  for (const invalid of [
    { code: '' }, { name: '  ' }, { venue: null }, { category: 2 },
    { startsAt: 'invalid date' }, { priceCents: -1 }, { priceCents: '2500' },
  ]) {
    assert.equal((await requestJson(app, '/api/events', { ...eventDetails, ...invalid }, admin)).status, 400);
    assert.equal((await requestJson(app, path, { ...eventDetails, ...invalid }, admin, 'PUT')).status, 400);
  }
  for (const availableSeats of [-1, 1.5, '3', undefined]) {
    assert.equal((await requestJson(app, '/api/events', { ...eventDetails, availableSeats }, admin)).status, 400);
  }
  assert.deepEqual((await requestJson(app, '/api/events/manage', undefined, admin)).body, [original.body]);
});

test('invalid and overflowing seat additions leave available inventory unchanged', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const admin = await signInForEventTest(app, db, 'admin');
  for (const seats of [undefined, 0, -1, 1.5, '2', Number.MAX_SAFE_INTEGER]) {
    assert.equal((await requestJson(app, '/api/events/1/add-seats', { seats }, admin)).status, 400);
  }
  assert.equal(db.prepare('SELECT available_seats AS seats FROM events WHERE id = 1').get()?.seats, eventDetails.availableSeats);
});

test('admin routes reject missing or invalid tokens and signed-in customers', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const originalCount = db.prepare('SELECT COUNT(*) AS count FROM events').get()?.count;
  const customer = await signInForEventTest(app, db, 'customer');
  const forged = `Bearer ${'a'.repeat(43)}`;
  const requests = [
    { path: '/api/events/manage', method: 'GET' },
    { path: '/api/events', method: 'POST', data: { ...eventDetails, code: 'NEW' } },
    { path: '/api/events/1', method: 'PUT', data: { ...eventDetails, name: 'New name' } },
    { path: '/api/events/1', method: 'DELETE' },
    { path: '/api/events/1/add-seats', method: 'POST', data: { seats: 5 } },
  ];
  for (const { path, method, data } of requests) {
    for (const [token, status] of [[undefined, 401], [forged, 401], [customer, 403]] as const) {
      const response = await requestJson(app, path, data, token, method);
      assert.equal(response.status, status, method + ' ' + path);
    }
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM events').get()?.count, originalCount);
  assert.deepEqual({ ...db.prepare('SELECT name, available_seats AS seats FROM events WHERE id = 1').get() },
    { name: eventDetails.name, seats: eventDetails.availableSeats });
});

test('admin update, deletion and seat addition return 404 for unknown events', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  const admin = await signInForEventTest(app, db, 'admin');

  assert.equal((await requestJson(app, '/api/events/999', eventDetails, admin, 'PUT')).status, 404);
  assert.equal((await requestJson(app, '/api/events/999', undefined, admin, 'DELETE')).status, 404);
  assert.equal((await requestJson(app, '/api/events/999/add-seats', { seats: 10 }, admin)).status, 404);
});

test('events with confirmed or cancelled booking history cannot be deleted', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const admin = await signInForEventTest(app, db, 'admin', { ...credentials, email: 'admin@example.test' });
  const customer = await signInForEventTest(app, db, 'customer');
  const booked = await requestJson(app, '/api/events/1/book', { tickets: 1 }, customer);
  assert.equal(booked.status, 201);
  const remove = () => requestJson(app, '/api/events/1', undefined, admin, 'DELETE');
  assert.equal((await remove()).status, 409);
  assert.equal((await requestJson(app, `/api/bookings/${booked.body.id}/cancel`, {}, customer)).status, 200);
  assert.equal((await remove()).status, 409);
  assert.ok(db.prepare('SELECT id FROM events WHERE id = 1').get());
  const history = await requestJson(app, '/api/bookings/me', undefined, customer);
  assert.deepEqual(history.body.map(({ id, status }) => ({ id, status })), [{ id: booked.body.id, status: 'cancelled' }]);
});

test('a booking insert failure rolls back the seat decrement', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  app.set('env', 'test');
  seedEventListings(db);
  const customer = await signInForEventTest(app, db, 'customer');
  db.exec(`
    CREATE TRIGGER fail_booking BEFORE INSERT ON bookings
    BEGIN
      SELECT RAISE(ABORT, 'forced insert failure');
    END;
  `);

  const result = await requestJson(app, '/api/events/1/book', { tickets: 2 }, customer);
  assert.equal(result.status, 500);
  assert.equal(db.prepare('SELECT available_seats AS seats FROM events WHERE id = 1').get()?.seats, eventDetails.availableSeats);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM bookings').get()?.count, 0);
  db.exec('DROP TRIGGER fail_booking');
  assert.equal((await requestJson(app, '/api/events/1/book', { tickets: 2 }, customer)).status, 201);
});

test('category search uses case-insensitive substrings and reversed ranges have no results', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  const customer = await signInForEventTest(app, db, 'customer');
  const search = (params: Record<string, string>) =>
    requestJson(app, `/api/events/search?${new URLSearchParams(params)}`, undefined, customer);
  const category = await search({ category: 'mUs' });
  assert.equal(category.status, 200);
  assert.ok(category.body.some((event) => event.code === eventDetails.code));
  assert.ok(category.body.every((event) => event.category === 'Music'));

  const emptySearches: Record<string, string>[] = [
    { from: '2030-06-30', to: '2030-06-10' },
    { minPrice: '50', maxPrice: '25' },
    { category: 'no such category' },
  ];
  for (const params of emptySearches) {
    assert.deepEqual(await search(params), { status: 200, body: [] });
  }
  assert.equal((await search({ from: 'invalid' })).status, 400);
  assert.equal((await search({ minPrice: 'invalid' })).status, 400);
});

test('stale last-seat availability is rejected with an error and a refresh reads zero seats', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const app = createApp(db, () => Date.parse(listingClock));
  seedEventListings(db);
  db.exec('UPDATE events SET available_seats = 1 WHERE id = 1');
  const buyer = await signInForEventTest(app, db, 'customer');
  const stale = await signInForEventTest(app, db, 'customer', { ...credentials, email: 'other@example.test' });
  const list = async () => {
    const response = await requestJson(app, '/api/events', undefined, stale);
    assert.equal(response.status, 200);
    return response.body.find((event) => event.id === 1);
  };
  assert.equal((await list())?.availableSeats, 1);
  assert.equal((await requestJson(app, '/api/events/1/book', { tickets: 1 }, buyer)).status, 201);
  const rejected = await requestJson(app, '/api/events/1/book', { tickets: 1 }, stale);
  assert.equal(rejected.status, 409);
  assert.match(rejected.body.error, /unavailable/i);
  assert.equal((await list())?.availableSeats, 0);
  assert.deepEqual((await requestJson(app, '/api/bookings/me', undefined, stale)).body, []);
});
