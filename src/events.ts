import type { DatabaseSync } from 'node:sqlite';

type EventInput = Partial<Record<'code' | 'name' | 'venue' | 'category' | 'startsAt' | 'priceCents' | 'availableSeats', unknown>>;

function readText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function initializeEvents(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      available_seats INTEGER NOT NULL CHECK (available_seats >= 0)
    )
  `);
}

const demoEvents = [
  ['DEMO-JAZZ', 'Chennai Jazz Evening', 'Music Academy, Chennai', 'Music', '2030-02-16T13:30:00.000Z', 75000, 120],
  ['DEMO-THEATRE', 'Bengaluru Theatre Festival', 'Ranga Shankara, Bengaluru', 'Theatre', '2030-03-09T12:30:00.000Z', 45000, 80],
  ['DEMO-TECH', 'Hyderabad Developer Conference', 'HITEX, Hyderabad', 'Technology', '2030-04-20T04:30:00.000Z', 0, 200],
  ['DEMO-SPORT', 'Pune Futsal Championship', 'Balewadi Sports Complex, Pune', 'Sports', '2030-05-11T10:30:00.000Z', 25000, 150],
] as const;

export function seedDemoEvents(db: DatabaseSync) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO events
      (code, name, venue, category, starts_at, price_cents, available_seats)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const event of demoEvents) insert.run(...event);
}

export function createEvent(db: DatabaseSync, input: EventInput | null | undefined) {
  const code = readText(input?.code).toUpperCase();
  const name = readText(input?.name);
  const venue = readText(input?.venue);
  const category = readText(input?.category);
  const startTimestamp = Date.parse(readText(input?.startsAt));
  const priceCents = input?.priceCents;
  const availableSeats = input?.availableSeats;
  if (!code || !name || !venue || !category || !Number.isFinite(startTimestamp)
    || !isNonnegativeInteger(priceCents) || !isNonnegativeInteger(availableSeats)) {
    return { status: 400, body: { error: 'Provide a code, name, venue, category, valid start time, and nonnegative integer price and seats.' } };
  }

  const startsAt = new Date(startTimestamp).toISOString();
  const row = db.prepare(`
    INSERT INTO events (code, name, venue, category, starts_at, price_cents, available_seats)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (code) DO NOTHING
    RETURNING id
  `).get(code, name, venue, category, startsAt, priceCents, availableSeats);

  if (!row) return { status: 409, body: { error: 'An event with this code already exists.' } };
  return { status: 201, body: { id: Number(row.id), code, name, venue, category, startsAt, priceCents, availableSeats } };
}

function dateBound(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function priceBound(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [units, fraction = ''] = value.split('.');
  const cents = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function listUpcomingEvents(db: DatabaseSync, now: number, query: Record<string, unknown> = {}) {
  const conditions = ['starts_at > ?'];
  const values: Array<string | number> = [new Date(now).toISOString()];

  for (const field of ['name', 'venue', 'category']) {
    const value = query[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value.trim()) return null;
    conditions.push(`instr(lower(${field}), lower(?)) > 0`);
    values.push(value.trim());
  }

  const bounds = [
    { key: 'from', condition: 'starts_at >= ?', parse: dateBound },
    { key: 'to', condition: 'starts_at <= ?', parse: dateBound },
    { key: 'minPrice', condition: 'price_cents >= ?', parse: priceBound },
    { key: 'maxPrice', condition: 'price_cents <= ?', parse: priceBound },
  ];
  for (const { key, condition, parse } of bounds) {
    const value = query[key];
    if (value === undefined) continue;
    const bound = typeof value === 'string' ? parse(value.trim()) : null;
    if (bound === null) return null;
    conditions.push(condition);
    values.push(bound);
  }

  return db.prepare(`
    SELECT id, code, name, venue, category, starts_at AS startsAt,
           price_cents AS priceCents, available_seats AS availableSeats
    FROM events
    WHERE ${conditions.join(' AND ')}
    ORDER BY starts_at, id
  `).all(...values);
}

const eventFields = 'id, code, name, venue, category, starts_at AS startsAt, price_cents AS priceCents, available_seats AS availableSeats';

export function manageEvents(db: DatabaseSync) {
  return db.prepare(`SELECT ${eventFields} FROM events ORDER BY starts_at, id`).all();
}

export function updateEvent(db: DatabaseSync, id: number, input: EventInput | null | undefined) {
  const code = readText(input?.code).toUpperCase();
  const name = readText(input?.name);
  const venue = readText(input?.venue);
  const category = readText(input?.category);
  const startsAt = dateBound(readText(input?.startsAt));
  const price = input?.priceCents;
  if (!code || !name || !venue || !category || !startsAt || !isNonnegativeInteger(price)) {
    return { status: 400, body: { error: 'Provide valid event details.' } };
  }
  const row = db.prepare(`
    UPDATE OR IGNORE events SET code = ?, name = ?, venue = ?, category = ?, starts_at = ?, price_cents = ?
    WHERE id = ? RETURNING ${eventFields}
  `).get(code, name, venue, category, startsAt, price, id);
  if (row) return { status: 200, body: row };
  if (db.prepare('SELECT id FROM events WHERE id = ?').get(id)) {
    return { status: 409, body: { error: 'An event with this code already exists.' } };
  }
  return { status: 404, body: { error: 'Event not found.' } };
}

export function addSeats(db: DatabaseSync, id: number, seats: unknown) {
  if (!isNonnegativeInteger(seats) || seats === 0) {
    return { status: 400, body: { error: 'Enter a positive whole number of seats.' } };
  }
  const event = db.prepare(`
    UPDATE events SET available_seats = available_seats + ?
    WHERE id = ? AND available_seats <= ? RETURNING ${eventFields}
  `).get(seats, id, Number.MAX_SAFE_INTEGER - seats);
  if (event) return { status: 200, body: event };
  if (db.prepare('SELECT id FROM events WHERE id = ?').get(id)) {
    return { status: 400, body: { error: 'Seat inventory is too large.' } };
  }
  return { status: 404, body: { error: 'Event not found.' } };
}

export function deleteEvent(db: DatabaseSync, id: number) {
  const deleted = db.prepare(`
    DELETE FROM events WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE event_id = ?)
  `).run(id, id);
  if (deleted.changes) return { status: 204 };
  if (db.prepare('SELECT id FROM events WHERE id = ?').get(id)) {
    return { status: 409, body: { error: 'Events with booking history cannot be deleted.' } };
  }
  return { status: 404, body: { error: 'Event not found.' } };
}
