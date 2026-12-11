import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { initializeAccounts, registerCustomer, RegistrationError } from './accounts.ts';
import { createAuthentication, requireAdmin } from './auth.ts';
import { createEvent, initializeEvents, listUpcomingEvents } from './events.ts';

function openDatabase() {
  mkdirSync('data', { recursive: true });
  return new DatabaseSync('data/tickets.sqlite');
}

export function createApp(db = openDatabase(), now = Date.now) {
  initializeAccounts(db);
  initializeEvents(db);
  const auth = createAuthentication(db, now);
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

  app.post('/api/auth/login', (request, response) => {
    const session = auth.login(request.body);
    if (!session) {
      response.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    response.set('Cache-Control', 'no-store').json(session);
  });

  app.get('/api/auth/me', auth.requireAuthentication, (_request, response) => {
    response.set('Cache-Control', 'no-store').json(response.locals.user);
  });

  app.post('/api/events', auth.requireAuthentication, requireAdmin, (request, response) => {
    const result = createEvent(db, request.body);
    response.status(result.status).json(result.body);
  });

  app.get('/api/events', auth.requireAuthentication, (_request, response) => {
    response.json(listUpcomingEvents(db, now()));
  });

  app.get('/api/events/search', auth.requireAuthentication, (request, response) => {
    const events = listUpcomingEvents(db, now(), request.query);
    if (events === null) {
      response.status(400).json({ error: 'Invalid event search filters.' });
      return;
    }
    response.json(events);
  });

  return app;
}
