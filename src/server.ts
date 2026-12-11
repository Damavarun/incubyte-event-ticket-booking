import { existsSync } from 'node:fs';
import express from 'express';
import { createApp } from './app.ts';

const app = createApp();
if (existsSync('dist/index.html')) app.use(express.static('dist'));
const port = Number(process.env.PORT ?? 3000);
app.listen(port, '127.0.0.1', () => console.log(`Ticket booking: http://127.0.0.1:${port}`));
