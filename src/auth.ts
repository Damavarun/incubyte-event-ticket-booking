import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { RequestHandler } from 'express';
import type { Registration } from './accounts.ts';

const sessionLifetimeMs = 60 * 60 * 1000;
const dummySalt = '0'.repeat(32);
const dummyHash = Buffer.alloc(64);

function tokenDigest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export const requireAdmin: RequestHandler = (_request, response, next) => {
  if (response.locals.user?.role !== 'admin') {
    response.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
};

export function createAuthentication(db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_digest TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions (expires_at)
  `);

  function login(input: Registration | null | undefined) {
    const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = input?.password;
    if (!email || email.length > 254 || typeof password !== 'string' || password.length > 128) return null;

    const account = db.prepare('SELECT id, email, role, password_hash FROM users WHERE email = ?').get(email);
    const stored = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(String(account?.password_hash ?? ''));
    const actualHash = scryptSync(password, stored?.[1] ?? dummySalt, 64);
    const expectedHash = stored ? Buffer.from(stored[2], 'hex') : dummyHash;
    if (!timingSafeEqual(actualHash, expectedHash) || !stored || !account) return null;

    const token = randomBytes(32).toString('base64url');
    const timestamp = now();
    db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(timestamp);
    db.prepare('INSERT INTO auth_sessions (token_digest, user_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenDigest(token), account.id, timestamp + sessionLifetimeMs);
    return { token, user: { id: account.id, email: account.email, role: account.role } };
  }

  const requireAuthentication: RequestHandler = (request, response, next) => {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.get('Authorization') ?? '')?.[1];
    const user = token && db.prepare(`
      SELECT users.id, users.email, users.role
      FROM auth_sessions JOIN users ON users.id = auth_sessions.user_id
      WHERE auth_sessions.token_digest = ? AND auth_sessions.expires_at > ?
    `).get(tokenDigest(token), now());

    if (!user) {
      response.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'Authentication required.' });
      return;
    }
    response.locals.user = user;
    next();
  };

  return { login, requireAuthentication };
}
