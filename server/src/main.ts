import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { pino } from 'pino';
import { loadConfig } from './config.ts';
import { connectDatabase } from './db/connection.ts';
import { ensureSchema } from './db/schema.ts';
import { createApp } from './http/app.ts';
import { smtpDelivery } from './mail/mailer.ts';
import { createLiveHub } from './services/live.ts';

const config = loadConfig();
const logger = pino({
  level: config.LOG_LEVEL,
  ...(config.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { ignore: 'pid,hostname', translateTime: 'HH:MM:ss' } } }
    : {}),
});

// An unexpected failure leaves unknown state behind, so stop and let the host restart the process.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (error) => {
    logger.fatal({ err: error }, event);
    process.exit(1);
  });
}

async function connectWithRetry() {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await connectDatabase(config);
    } catch (error) {
      if (attempt === 5) throw error;
      const wait = 500 * 2 ** attempt;
      logger.warn({ attempt, reason: (error as Error).name }, `MongoDB is not reachable; retrying in ${wait} ms`);
      await sleep(wait);
    }
  }
}

const database = await connectWithRetry();
await ensureSchema(database);
logger.info({ database: config.MONGODB_DB }, 'MongoDB connected');

// Lets browser tests run many sign-ins. Ignored in production.
const limitMultiplier = config.NODE_ENV === 'production' ? 1 : Number(process.env.RATE_LIMIT_MULTIPLIER ?? 1);
const webDir = fileURLToPath(new URL('../../web/dist', import.meta.url));
const live = createLiveHub();
const deliver = smtpDelivery(config);
if (!deliver) logger.info('SMTP_URL is empty: emails are kept for the admin to read and not sent');
const app = createApp({ config, database, logger, webDir, limitMultiplier, live, deliver });
const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, app);
server.listen(config.PORT, () => logger.info(`API listening on http://localhost:${config.PORT}`));

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close();
  live.closeAll();
  server.closeIdleConnections();
  await new Promise((resolve) => server.once('close', resolve));
  await database.client.close();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void shutdown(signal));
