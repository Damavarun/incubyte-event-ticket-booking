import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { initializeAccounts, registerCustomer, RegistrationError } from './accounts.ts';
import { createAuthentication, requireAdmin } from './auth.ts';
import { addSeats, createEvent, deleteEvent, initializeEvents, listUpcomingEvents, manageEvents, seedDemoEvents, updateEvent } from './events.ts';

import { book, cancelBooking, initializeBookings, listBookings } from './bookings.ts';

function openDatabase() {
  mkdirSync('data', { recursive: true });
  return new DatabaseSync('data/tickets.sqlite');
}

export function createApp(db = openDatabase(), now = Date.now, includeDemoEvents = false) {
  initializeAccounts(db);
  initializeEvents(db);
  if (includeDemoEvents) seedDemoEvents(db);
  initializeBookings(db);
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

  app.get('/api/events/manage', auth.requireAuthentication, requireAdmin, (_request, response) => {
    response.json(manageEvents(db));
  });

  app.put('/api/events/:id', auth.requireAuthentication, requireAdmin, (request, response) => {
    const result = updateEvent(db, Number(request.params.id), request.body);
    response.status(result.status).json(result.body);
  });

  app.delete('/api/events/:id', auth.requireAuthentication, requireAdmin, (request, response) => {
    const result = deleteEvent(db, Number(request.params.id));
    if (result.status === 204) response.status(204).end();
    else response.status(result.status).json(result.body);
  });

  app.post('/api/events/:id/add-seats', auth.requireAuthentication, requireAdmin, (request, response) => {
    const result = addSeats(db, Number(request.params.id), request.body?.seats);
    response.status(result.status).json(result.body);
  });

  app.post('/api/events/:id/book', auth.requireAuthentication, (request, response) => {
    const result = book(db, Number(request.params.id), response.locals.user.id, request.body?.tickets, new Date(now()).toISOString());
    response.status(result.status).json(result.body);
  });

  app.get('/api/bookings/me', auth.requireAuthentication, (_request, response) => {
    response.json(listBookings(db, response.locals.user.id));
  });

  app.post('/api/bookings/:id/cancel', auth.requireAuthentication, (request, response) => {
    const result = cancelBooking(db, Number(request.params.id), response.locals.user.id, new Date(now()).toISOString());
    response.status(result.status).json(result.body);
  });


  return app;
}
