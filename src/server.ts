import { existsSync } from 'node:fs';
import express from 'express';
import { createApp } from './app.ts';

const app = createApp(undefined, Date.now, process.env.SEED_DEMO_EVENTS === 'true');
if (existsSync('dist/index.html')) app.use(express.static('dist'));
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
app.listen(port, host, () => console.log(`Ticket booking: http://${host}:${port}`));
