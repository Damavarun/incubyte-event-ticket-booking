import type { DatabaseSync } from 'node:sqlite';

export type Registration = { email?: unknown; password?: unknown; role?: unknown };

export function registerCustomer(_db: DatabaseSync, _input: Registration): { id: number; email: string; role: 'customer' } {
  throw new Error('Customer registration is not implemented');
}
