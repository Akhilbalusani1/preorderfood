import {
  bookingsQuerySchema,
  browseQuerySchema,
  createBookingSchema,
  idempotencyKeySchema,
  messageSchema,
  newTimeSchema,
  quoteSchema,
  slotsQuerySchema,
  slugSchema,
} from '@pof/shared';
import { Router } from 'express';
import type { AuthService } from '../../services/auth.ts';
import type { BookingService } from '../../services/bookings.ts';
import type { createBrowseService } from '../../services/browse.ts';
import { currentUser, idParam, parse, requireUser, type Limits, type SessionCookie } from '../middleware.ts';

export function browseRoutes(browse: ReturnType<typeof createBrowseService>, now: () => Date) {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json(await browse.list(parse(browseQuerySchema, req.query), now()));
  });
  router.get('/:slug', async (req, res) => {
    res.json({ data: await browse.detail(parse(slugSchema, req.params.slug), now()) });
  });
  router.get('/:slug/slots', async (req, res) => {
    const { date, party } = parse(slotsQuerySchema, req.query);
    res.json({ data: await browse.slotsOn(parse(slugSchema, req.params.slug), date, party, now()) });
  });
  return router;
}

export function bookingRoutes(bookings: BookingService, auth: AuthService, cookie: SessionCookie, limits: Limits, now: () => Date) {
  const router = Router();
  // Public so visitors see an exact bill before deciding to register.
  router.post('/quote', async (req, res) => {
    res.json({ data: await bookings.quote(parse(quoteSchema, req.body)) });
  });
  router.use(requireUser(auth, cookie));
  router.post('/', limits.book, async (req, res) => {
    const input = parse(createBookingSchema, req.body);
    const key = parse(idempotencyKeySchema, req.headers['idempotency-key']);
    const { booking, created } = await bookings.create(currentUser(req), input, key, now());
    res.status(created ? 201 : 200).json({ data: booking });
  });
  router.get('/', async (req, res) => {
    res.json(await bookings.listMine(currentUser(req), parse(bookingsQuerySchema, req.query), now()));
  });
  router.get('/:id', async (req, res) => {
    res.json({ data: await bookings.getMine(currentUser(req), idParam(req, 'id').toHexString(), now()) });
  });
  router.post('/:id/cancel', async (req, res) => {
    res.json({ data: await bookings.cancelMine(currentUser(req), idParam(req, 'id').toHexString(), now()) });
  });
  router.post('/:id/time', limits.message, async (req, res) => {
    const wanted = new Date(parse(newTimeSchema, req.body).arrivalAt);
    res.json({ data: await bookings.requestTime(currentUser(req), idParam(req, 'id').toHexString(), wanted, now()) });
  });
  router.get('/:id/messages', async (req, res) => {
    res.json({ data: await bookings.myMessages(currentUser(req), idParam(req, 'id').toHexString()) });
  });
  router.post('/:id/messages', limits.message, async (req, res) => {
    const { text } = parse(messageSchema, req.body);
    res.status(201).json({ data: await bookings.sendMine(currentUser(req), idParam(req, 'id').toHexString(), text, now()) });
  });
  router.post('/:id/read', async (req, res) => {
    await bookings.readMine(currentUser(req), idParam(req, 'id').toHexString());
    res.status(204).end();
  });
  return router;
}
