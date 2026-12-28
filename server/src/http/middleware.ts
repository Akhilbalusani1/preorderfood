import { idSchema, type Role } from '@pof/shared';
import { parseCookie, stringifySetCookie } from 'cookie';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { MongoNetworkError, MongoServerSelectionError, MongoTopologyClosedError, ObjectId } from 'mongodb';
import type { z } from 'zod';
import type { Database, UserDoc } from '../db/collections.ts';
import { AppError, forbidden } from '../errors.ts';
import type { AuthService } from '../services/auth.ts';
import type { Background } from '../services/live.ts';
import { mongoLimitStore } from './limit-store.ts';

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
  throw new AppError(422, 'VALIDATION_FAILED', 'Check the highlighted details and try again.', fields);
}

export function idParam(req: Request, name: string): ObjectId {
  const result = idSchema.safeParse(req.params[name]);
  if (!result.success) throw new AppError(400, 'BAD_REQUEST', 'That link is not valid.');
  return new ObjectId(result.data);
}

/* ---------- Session cookie ---------- */

export function createSessionCookie(secure: boolean) {
  // The __Host- prefix makes browsers insist on Secure, Path=/ and no Domain.
  const name = secure ? '__Host-pof_session' : 'pof_session';
  const base = { httpOnly: true, secure, sameSite: 'lax', path: '/' } as const;
  return {
    read: (req: Request) => parseCookie(req.headers.cookie ?? '')[name],
    write: (res: Response, token: string, expires: Date) => res.append('Set-Cookie', stringifySetCookie({ name, value: token, expires, ...base })),
    clear: (res: Response) => res.append('Set-Cookie', stringifySetCookie({ name, value: '', expires: new Date(0), ...base })),
  };
}
export type SessionCookie = ReturnType<typeof createSessionCookie>;

const signedIn = new WeakMap<Request, UserDoc>();
export function currentUser(req: Request): UserDoc {
  const user = signedIn.get(req);
  if (!user) throw new AppError(401, 'NOT_SIGNED_IN', 'Sign in to continue.');
  return user;
}

/** The role comes from the database on every request, never from the client. */
export const requireUser =
  (auth: AuthService, cookie: SessionCookie, ...roles: Role[]): RequestHandler =>
  async (req, _res, next) => {
    const token = cookie.read(req);
    const user = token ? await auth.userForToken(token) : null;
    if (!user) throw new AppError(401, 'NOT_SIGNED_IN', 'Sign in to continue.');
    if (roles.length > 0 && !roles.includes(user.role)) throw forbidden();
    signedIn.set(req, user);
    next();
  };

/* ---------- Request guards ---------- */

/** CSRF defence: browsers always send Origin on cross-site writes and scripts cannot forge it. */
export const requireKnownOrigin =
  (origins: readonly string[]): RequestHandler =>
  (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (!req.headers.origin || !origins.includes(req.headers.origin))
      throw new AppError(403, 'BAD_ORIGIN', 'This request did not come from the app.');
    if (Number(req.headers['content-length'] ?? 0) > 0 && !req.is(['application/json', 'image/jpeg', 'image/png', 'image/webp'])) {
      throw new AppError(400, 'BAD_REQUEST', 'Send JSON.');
    }
    next();
  };

const limiter = (limit: number, minutes: number, extra: Parameters<typeof rateLimit>[0] = {}) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes and try again.');
    },
    ...extra,
  });

/**
 * Limits that protect accounts and people count in the database. The general one counts in this process: it only
 * softens floods, and should not cost a database write on every request.
 */
export function createLimits(database: Database, background: Background, multiplier: number) {
  const n = (limit: number) => limit * multiplier;
  const store = (name: string) => ({ store: mongoLimitStore(database, name, background) });
  return {
    everything: limiter(n(300), 1),
    register: limiter(n(10), 60, store('register')),
    signInByIp: limiter(n(40), 15, { ...store('sign-in-ip'), skipSuccessfulRequests: true }),
    signInByAccount: limiter(n(8), 15, {
      ...store('sign-in-account'),
      skipSuccessfulRequests: true,
      keyGenerator: (req) =>
        `${ipKeyGenerator(req.ip ?? '')}|${String((req.body as { email?: unknown } | undefined)?.email ?? '')
          .trim()
          .toLowerCase()
          .slice(0, 254)}`,
    }),
    password: limiter(n(8), 15, { ...store('password'), skipSuccessfulRequests: true }),
    book: limiter(n(20), 10, store('book')),
    message: limiter(n(30), 1, store('message')),
    upload: limiter(n(60), 10, store('upload')),
  };
}
export type Limits = ReturnType<typeof createLimits>;

/* ---------- Errors ---------- */

const isDatabaseOutage = (error: unknown) =>
  [MongoNetworkError, MongoServerSelectionError, MongoTopologyClosedError].some((type) => error instanceof type) ||
  // The driver does not export this class.
  (error instanceof Error && error.name === 'MongoWaitQueueTimeoutError');

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (isDatabaseOutage(error)) return new AppError(503, 'UNAVAILABLE', 'The service is briefly unavailable. Try again in a moment.');
  const type = (error as { type?: string } | null)?.type;
  if (type === 'entity.too.large') return new AppError(413, 'BAD_REQUEST', 'That request is too large.');
  if (type?.startsWith('entity.') || type?.startsWith('encoding.')) return new AppError(400, 'BAD_REQUEST', 'The request could not be read.');
  // Raised by the static file handler for a missing photo or script.
  if ((error as { status?: number } | null)?.status === 404) return new AppError(404, 'NOT_FOUND', 'There is nothing at this address.');
  if (error instanceof URIError) return new AppError(400, 'BAD_REQUEST', 'That link is not valid.');
  return new AppError(500, 'INTERNAL', 'Something went wrong on our side. Try again in a moment.');
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const known = toAppError(error);
  if (known.status >= 500) req.log.error({ err: error }, known.code);
  res.status(known.status).json({ error: { code: known.code, message: known.message, fields: known.fields, requestId: String(req.id) } });
};
