import type { RequestHandler, Response } from 'express';
import { AppError } from '../errors.ts';
import type { AuthService } from '../services/auth.ts';
import type { LiveHub } from '../services/live.ts';
import { currentUser, type SessionCookie } from './middleware.ts';

const HEARTBEAT_MS = 25_000;
const MAX_TABS = 8;

/** Server-sent events: one long response that carries short "something changed" notes. */
export const liveStream =
  (hub: LiveHub, auth: AuthService, cookie: SessionCookie): RequestHandler =>
  (req, res: Response) => {
    const user = currentUser(req);
    if (hub.countFor(user._id) >= MAX_TABS) throw new AppError(429, 'RATE_LIMITED', 'Too many open pages.');
    const token = cookie.read(req)!;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write('retry: 4000\n\n');

    const listener = {
      user,
      send: (event: object) => void res.write(`data: ${JSON.stringify(event)}\n\n`),
      close: () => void res.end(),
    };
    const remove = hub.add(listener);
    // Also notices sign-out, blocking and changed access on a connection that never makes another request.
    const heartbeat = setInterval(() => {
      auth.userForToken(token).then(
        (fresh) => {
          if (!fresh) return res.end();
          listener.user = fresh;
          res.write(':\n\n');
        },
        () => res.end(),
      );
    }, HEARTBEAT_MS);
    res.on('close', () => {
      clearInterval(heartbeat);
      remove();
    });
  };
