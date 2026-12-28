import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { liveQuerySchema } from '@pof/shared';
import express from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Config } from '../config.ts';
import type { Database } from '../db/collections.ts';
import { AppError } from '../errors.ts';
import { simulatedDeposits, type DepositGateway } from '../payments/deposit.ts';
import { createMailer, type Deliver } from '../mail/mailer.ts';
import { createAuthService } from '../services/auth.ts';
import { createBrowseService } from '../services/browse.ts';
import { createBookingService } from '../services/bookings.ts';
import { createLiveFeed, noBackground, type Background } from '../services/live.ts';
import { createRestaurantService } from '../services/restaurants.ts';
import { createLimits, createSessionCookie, currentUser, errorHandler, idParam, parse, requireKnownOrigin, requireUser } from './middleware.ts';
import { authRoutes } from './routes/auth.ts';
import { adminRoutes, manageRoutes } from './routes/back-office.ts';
import { bookingRoutes, browseRoutes } from './routes/guest.ts';

export interface AppOptions {
  config: Config;
  database: Database;
  logger: Logger;
  /** Folder of the built interface. Omitted in development, where Vite serves it. */
  webDir?: string;
  now?: () => Date;
  deposits?: DepositGateway;
  /** Sends an email. Null keeps emails in the database only. */
  deliver?: Deliver | null;
  background?: Background;
  limitMultiplier?: number;
}

export function createApp({
  config,
  database,
  logger,
  webDir,
  now = () => new Date(),
  deposits = simulatedDeposits,
  deliver = null,
  background = noBackground,
  limitMultiplier = 1,
}: AppOptions) {
  const app = express();
  const production = config.NODE_ENV === 'production';
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.set('query parser', 'simple');
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      genReqId: () => randomUUID(),
      autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') ?? false },
      // Only what is needed to trace a request: no headers, cookies, bodies or query strings.
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ status: res.statusCode }),
      },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          ...(production ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      strictTransportSecurity: production,
    }),
  );

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/api/health/ready', async (_req, res) => {
    const ping = database.db.command({ ping: 1 }).then(
      () => true,
      () => false,
    );
    const ready = await Promise.race([ping, sleep(2_000, false, { ref: false })]);
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });

  const cookie = createSessionCookie(production);
  const limits = createLimits(database, background, limitMultiplier);
  const auth = createAuthService(database);
  const live = createLiveFeed(database, background);
  const mailer = createMailer(database, logger, deliver, config.ADMIN_EMAIL, background);
  const publicUrl = (config.PUBLIC_URL || config.APP_ORIGINS[0]!).replace(/\/$/, '');
  const restaurants = createRestaurantService(database, auth, mailer, live, publicUrl);
  const bookings = createBookingService(database, deposits, live);

  const api = express.Router();
  // Photos never change once stored, and a page may show many, so they skip the request limit below.
  api.get('/photos/:id', async (req, res) => {
    const { type, data } = await restaurants.photo(idParam(req, 'id'));
    res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(data);
  });
  api.use(limits.everything, requireKnownOrigin(config.APP_ORIGINS), express.json({ limit: '32kb' }));
  api.get('/live', requireUser(auth, cookie), async (req, res) => {
    const { after } = parse(liveQuerySchema, req.query);
    res.json({ data: await live.since(currentUser(req), after === undefined ? undefined : new Date(after)) });
  });
  api.use('/auth', authRoutes(auth, restaurants, cookie, limits));
  api.use('/restaurants', browseRoutes(createBrowseService(database), now));
  api.use('/bookings', bookingRoutes(bookings, auth, cookie, limits, now));
  api.use('/manage', manageRoutes(restaurants, bookings, auth, cookie, limits, now));
  api.use('/admin', adminRoutes(restaurants, bookings, mailer, auth, cookie, now));
  app.use('/api/v1', api);
  app.use('/api', () => {
    throw new AppError(404, 'NOT_FOUND', 'There is nothing at this address.');
  });

  if (webDir && existsSync(join(webDir, 'index.html'))) {
    app.use('/assets', express.static(join(webDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use('/photos', express.static(join(webDir, 'photos'), { maxAge: '30d', fallthrough: false }));
    app.use(express.static(webDir, { index: false, maxAge: '1h' }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: webDir });
    });
  }
  app.use(errorHandler);
  return app;
}
