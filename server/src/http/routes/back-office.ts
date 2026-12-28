import {
  addPersonSchema,
  adminListSchema,
  adminRestaurantSchema,
  blockSchema,
  bookingsQuerySchema,
  manageRestaurantSchema,
  menuItemPatchSchema,
  menuItemSchema,
  messageSchema,
  pageQuerySchema,
  reviewSchema,
  statusChangeSchema,
  timeAnswerSchema,
} from '@pof/shared';
import express, { Router } from 'express';
import { AppError } from '../../errors.ts';
import type { Mailer } from '../../mail/mailer.ts';
import type { AuthService } from '../../services/auth.ts';
import type { BookingService } from '../../services/bookings.ts';
import { assertRestaurantAccess, type RestaurantService } from '../../services/restaurants.ts';
import { currentUser, idParam, parse, requireUser, type Limits, type SessionCookie } from '../middleware.ts';

export function manageRoutes(
  restaurants: RestaurantService,
  bookings: BookingService,
  auth: AuthService,
  cookie: SessionCookie,
  limits: Limits,
  now: () => Date,
) {
  const router = Router();
  router.use(requireUser(auth, cookie, 'restaurant', 'admin'));
  // Every route below this line that names a restaurant is checked here, once.
  router.use('/:rid', (req, _res, next) => {
    assertRestaurantAccess(currentUser(req), idParam(req, 'rid'));
    next();
  });

  router.get('/', async (req, res) => {
    res.json({ data: await restaurants.mine(currentUser(req)) });
  });
  router.get('/:rid', async (req, res) => {
    res.json({ data: await restaurants.one(idParam(req, 'rid')) });
  });
  router.patch('/:rid', async (req, res) => {
    res.json({ data: await restaurants.update(currentUser(req), idParam(req, 'rid'), parse(manageRestaurantSchema, req.body)) });
  });
  router.post('/:rid/resubmit', async (req, res) => {
    res.json({ data: await restaurants.resubmit(currentUser(req), idParam(req, 'rid')) });
  });
  router.post('/:rid/photos', limits.upload, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw new AppError(422, 'VALIDATION_FAILED', 'Use a JPEG, PNG or WebP photo.');
    res.status(201).json({ data: await restaurants.addPhoto(idParam(req, 'rid'), req.body) });
  });

  router.get('/:rid/bookings', async (req, res) => {
    res.json(await bookings.listForRestaurant(idParam(req, 'rid'), parse(bookingsQuerySchema, req.query), now()));
  });
  router.post('/:rid/bookings/:id/status', async (req, res) => {
    const input = parse(statusChangeSchema, req.body);
    res.json({ data: await bookings.changeStatus(currentUser(req), idParam(req, 'rid'), idParam(req, 'id').toHexString(), input, now()) });
  });
  router.post('/:rid/bookings/:id/time', async (req, res) => {
    const { accept } = parse(timeAnswerSchema, req.body);
    res.json({ data: await bookings.answerTime(currentUser(req), idParam(req, 'rid'), idParam(req, 'id').toHexString(), accept, now()) });
  });
  router.get('/:rid/bookings/:id/messages', async (req, res) => {
    res.json({ data: await bookings.ourMessages(idParam(req, 'rid'), idParam(req, 'id').toHexString()) });
  });
  router.post('/:rid/bookings/:id/messages', limits.message, async (req, res) => {
    const { text } = parse(messageSchema, req.body);
    res.status(201).json({ data: await bookings.sendOurs(idParam(req, 'rid'), idParam(req, 'id').toHexString(), text, now()) });
  });
  router.post('/:rid/bookings/:id/read', async (req, res) => {
    await bookings.readOurs(idParam(req, 'rid'), idParam(req, 'id').toHexString());
    res.status(204).end();
  });
  router.post('/:rid/broadcast', limits.message, async (req, res) => {
    const { text } = parse(messageSchema, req.body);
    res.json({ data: { sent: await bookings.broadcast(idParam(req, 'rid'), text, now()) } });
  });

  router.get('/:rid/menu', async (req, res) => {
    res.json({ data: await restaurants.menu(idParam(req, 'rid')) });
  });
  router.post('/:rid/menu', async (req, res) => {
    res.status(201).json({ data: await restaurants.addItem(currentUser(req), idParam(req, 'rid'), parse(menuItemSchema, req.body)) });
  });
  router.patch('/:rid/menu/:itemId', async (req, res) => {
    res.json({
      data: await restaurants.updateItem(currentUser(req), idParam(req, 'rid'), idParam(req, 'itemId'), parse(menuItemPatchSchema, req.body)),
    });
  });
  router.delete('/:rid/menu/:itemId', async (req, res) => {
    await restaurants.archiveItem(currentUser(req), idParam(req, 'rid'), idParam(req, 'itemId'));
    res.status(204).end();
  });
  return router;
}

export function adminRoutes(
  restaurants: RestaurantService,
  bookings: BookingService,
  mailer: Mailer,
  auth: AuthService,
  cookie: SessionCookie,
  now: () => Date,
) {
  const router = Router();
  router.use(requireUser(auth, cookie, 'admin'));
  router.get('/overview', async (_req, res) => {
    res.json({ data: await restaurants.overview() });
  });
  router.get('/restaurants', async (req, res) => {
    const { status, page } = parse(adminListSchema, req.query);
    res.json(await restaurants.list(status, page));
  });
  router.patch('/restaurants/:rid', async (req, res) => {
    res.json({ data: await restaurants.adminUpdate(currentUser(req), idParam(req, 'rid'), parse(adminRestaurantSchema, req.body)) });
  });
  router.post('/restaurants/:rid/review', async (req, res) => {
    res.json({ data: await restaurants.review(currentUser(req), idParam(req, 'rid'), parse(reviewSchema, req.body)) });
  });
  router.post('/restaurants/:rid/people', async (req, res) => {
    res.status(201).json({ data: await restaurants.addPerson(currentUser(req), idParam(req, 'rid'), parse(addPersonSchema, req.body).email) });
  });
  router.delete('/restaurants/:rid/people/:userId', async (req, res) => {
    await restaurants.removePerson(currentUser(req), idParam(req, 'rid'), idParam(req, 'userId'));
    res.status(204).end();
  });
  router.get('/bookings', async (req, res) => {
    res.json(await bookings.listAll(parse(bookingsQuerySchema, req.query), now()));
  });
  router.get('/accounts', async (req, res) => {
    res.json(await restaurants.accounts(parse(pageQuerySchema, req.query).page));
  });
  router.patch('/accounts/:userId', async (req, res) => {
    await restaurants.setBlocked(currentUser(req), idParam(req, 'userId'), parse(blockSchema, req.body).blocked);
    res.status(204).end();
  });
  router.get('/emails', async (req, res) => {
    res.json(await mailer.list(parse(pageQuerySchema, req.query).page));
  });
  router.post('/emails/:id/resend', async (req, res) => {
    res.json({ data: await mailer.resend(idParam(req, 'id')) });
  });
  router.get('/activity', async (req, res) => {
    res.json(await restaurants.activity(parse(pageQuerySchema, req.query).page));
  });
  return router;
}
