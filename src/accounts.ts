import { randomBytes, scryptSync } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type Registration = { email?: unknown; password?: unknown; role?: unknown };

export class RegistrationError extends Error {
  readonly status: 400 | 409;

  constructor(status: 400 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

export function initializeAccounts(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'admin'))
    )
  `);
}

export function registerCustomer(db: DatabaseSync, input: Registration | null | undefined) {
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = input?.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RegistrationError(400, 'Enter a valid email address.');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new RegistrationError(400, 'Password must be 8 to 128 characters.');
  }

  initializeAccounts(db);
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  const row = db.prepare(`
    INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'customer')
    ON CONFLICT (email) DO NOTHING
    RETURNING id
  `).get(email, `scrypt$${salt}$${hash}`);
  if (!row) throw new RegistrationError(409, 'An account with this email already exists.');

  return { id: Number(row.id), email, role: 'customer' as const };
}
