import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { registerCustomer, RegistrationError } from './accounts.ts';

function openDatabase() {
  mkdirSync('data', { recursive: true });
  return new DatabaseSync('data/tickets.sqlite');
}

export function createApp(db = openDatabase()) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.post('/api/auth/register', (request, response) => {
    try {
      response.status(201).json(registerCustomer(db, request.body));
    } catch (error) {
      if (!(error instanceof RegistrationError)) throw error;
      response.status(error.status).json({ error: error.message });
    }
  });

  return app;
}
