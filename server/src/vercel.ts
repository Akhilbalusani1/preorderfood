import type { IncomingMessage, ServerResponse } from 'node:http';
import { attachDatabasePool, waitUntil } from '@vercel/functions';
import { pino } from 'pino';
import { loadConfig, vercelDefaults } from './config.ts';
import { connectDatabase } from './db/connection.ts';
import { ensureSchema } from './db/schema.ts';
import { createApp } from './http/app.ts';
import { smtpDelivery } from './mail/mailer.ts';

/** Vercel starts and pauses copies of the server as needed. It serves the interface itself, so this is only the API. */
const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

async function start() {
  const config = loadConfig({ ...vercelDefaults(process.env), ...process.env });
  const database = await connectDatabase(config, attachDatabasePool);
  await ensureSchema(database);
  return createApp({ config, database, logger, deliver: smtpDelivery(config), background: waitUntil });
}

let app: ReturnType<typeof start> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    app ??= start();
    (await app)(req, res);
  } catch (error) {
    // Forget the failure, so the next request tries again.
    app = undefined;
    logger.fatal({ reason: (error as Error).name, detail: (error as Error).message }, 'The server could not start');
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The service is briefly unavailable. Try again in a moment.' } }));
  }
}
