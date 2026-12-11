import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { registerCustomer } from './accounts.ts';

try {
  mkdirSync('data', { recursive: true });
  const db = new DatabaseSync('data/tickets.sqlite');
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const user = registerCustomer(db, {
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
      });
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
      db.exec('COMMIT');
      console.log(`Created admin ${user.email}`);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
