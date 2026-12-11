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
