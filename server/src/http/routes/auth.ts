import { joinSchema, loginSchema, passwordChangeSchema, profileSchema, registerSchema } from '@pof/shared';
import { Router } from 'express';
import { toMe, type AuthService } from '../../services/auth.ts';
import type { RestaurantService } from '../../services/restaurants.ts';
import { currentUser, parse, requireUser, type Limits, type SessionCookie } from '../middleware.ts';

export function authRoutes(auth: AuthService, restaurants: RestaurantService, cookie: SessionCookie, limits: Limits) {
  const router = Router();
  const member = requireUser(auth, cookie);

  router.post('/register', limits.register, async (req, res) => {
    const { user, session } = await auth.register(parse(registerSchema, req.body));
    cookie.write(res, session.token, session.expiresAt);
    res.status(201).json({ data: toMe(user) });
  });
  /** A restaurant owner's sign-up: the account and its restaurant, which then waits for an admin. */
  router.post('/join', limits.register, async (req, res) => {
    const { user, session } = await restaurants.join(parse(joinSchema, req.body));
    cookie.write(res, session.token, session.expiresAt);
    res.status(201).json({ data: toMe(user) });
  });
  router.post('/login', limits.signInByIp, limits.signInByAccount, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const { user, session } = await auth.login(input);
    const previous = cookie.read(req);
    if (previous) await auth.logout(previous);
    cookie.write(res, session.token, session.expiresAt);
    res.json({ data: toMe(user) });
  });
  router.post('/logout', async (req, res) => {
    const token = cookie.read(req);
    if (token) await auth.logout(token);
    cookie.clear(res);
    res.status(204).end();
  });
  /** Answers null rather than 401 so a visitor's first page load is not an error. */
  router.get('/me', async (req, res) => {
    const token = cookie.read(req);
    const user = token ? await auth.userForToken(token) : null;
    res.json({ data: user ? toMe(user) : null });
  });
  router.patch('/me', member, async (req, res) => {
    res.json({ data: toMe(await auth.updateProfile(currentUser(req), parse(profileSchema, req.body))) });
  });
  router.post('/password', member, limits.password, async (req, res) => {
    const session = await auth.changePassword(currentUser(req), parse(passwordChangeSchema, req.body));
    cookie.write(res, session.token, session.expiresAt);
    res.status(204).end();
  });
  return router;
}
