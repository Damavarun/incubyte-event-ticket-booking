import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { registerCustomer } from '../src/accounts.ts';

test('registration always stores a customer and keeps the password out of the response and database', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const password = 'ticket-pass-2026';
  const account = registerCustomer(db, { email: ' Buyer@example.test ', password, role: 'admin' });
  assert.deepEqual(account, { id: 1, email: 'buyer@example.test', role: 'customer' });
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(account.id);
  assert.match(String(row?.password_hash), /^scrypt\$/);
  assert.ok(!String(row?.password_hash).includes(password));
});
