import type { DatabaseSync } from 'node:sqlite';

export function initializeBookings(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      tickets INTEGER NOT NULL CHECK (tickets > 0),
      total_price_cents INTEGER NOT NULL,
      booked_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled'))
    );
    CREATE INDEX IF NOT EXISTS bookings_user ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS bookings_event ON bookings(event_id);
  `);
}

function transaction<T>(db: DatabaseSync, work: () => T) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function book(db: DatabaseSync, eventId: number, userId: number, tickets: unknown, now: string) {
  if (typeof tickets !== 'number' || !Number.isSafeInteger(tickets) || tickets < 1) {
    return { status: 400, body: { error: 'Choose a positive whole number of tickets.' } };
  }
  return transaction(db, () => {
    const event = db.prepare('SELECT starts_at, price_cents, available_seats FROM events WHERE id = ?').get(eventId);
    if (!event) return { status: 404, body: { error: 'Event not found.' } };
    if (String(event.starts_at) <= now || Number(event.available_seats) < tickets) {
      return { status: 409, body: { error: 'The requested tickets are unavailable.' } };
    }
    const totalPriceCents = Number(event.price_cents) * tickets;
    if (!Number.isSafeInteger(totalPriceCents)) return { status: 400, body: { error: 'Booking total is too large.' } };
    db.prepare('UPDATE events SET available_seats = available_seats - ? WHERE id = ?').run(tickets, eventId);
    const result = db.prepare(`
      INSERT INTO bookings(event_id, user_id, tickets, total_price_cents, booked_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(eventId, userId, tickets, totalPriceCents, now);
    return { status: 201, body: { id: Number(result.lastInsertRowid), eventId, tickets, totalPriceCents, bookedAt: now, status: 'confirmed' } };
  });
}

export function listBookings(db: DatabaseSync, userId: number) {
  return db.prepare(`
    SELECT b.id, b.event_id AS eventId, e.name AS eventName, e.starts_at AS startsAt,
           b.tickets, b.total_price_cents AS totalPriceCents, b.booked_at AS bookedAt, b.status
    FROM bookings b JOIN events e ON e.id = b.event_id
    WHERE b.user_id = ? ORDER BY b.id DESC
  `).all(userId);
}

export function cancelBooking(db: DatabaseSync, id: number, userId: number, now: string) {
  return transaction(db, () => {
    const booking = db.prepare(`
      SELECT b.event_id, b.tickets, b.status, e.starts_at
      FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.id = ? AND b.user_id = ?
    `).get(id, userId);
    if (!booking) return { status: 404, body: { error: 'Booking not found.' } };
    if (booking.status !== 'confirmed' || String(booking.starts_at) <= now) {
      return { status: 409, body: { error: 'This booking cannot be cancelled.' } };
    }
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
    db.prepare('UPDATE events SET available_seats = available_seats + ? WHERE id = ?')
      .run(Number(booking.tickets), Number(booking.event_id));
    return { status: 200, body: { id, status: 'cancelled' } };
  });
}
