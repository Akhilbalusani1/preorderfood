import {
  browseQuerySchema,
  idempotencyKeySchema,
  myOrdersQuerySchema,
  placeOrderSchema,
  quoteSchema,
  slotsQuerySchema,
  slugSchema,
} from '@pof/shared';
import { Router } from 'express';
import type { AuthService } from '../../services/auth.ts';
import type { createBrowseService } from '../../services/browse.ts';
import type { createOrderService } from '../../services/orders.ts';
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
    const { date } = parse(slotsQuerySchema, req.query);
    res.json({ data: await browse.slotsOn(parse(slugSchema, req.params.slug), date, now()) });
  });
  return router;
}

export function orderRoutes(
  orders: ReturnType<typeof createOrderService>,
  auth: AuthService,
  cookie: SessionCookie,
  limits: Limits,
  now: () => Date,
) {
  const router = Router();
  // Public so visitors see an exact bill before deciding to register.
  router.post('/quote', async (req, res) => {
    res.json({ data: await orders.quote(parse(quoteSchema, req.body)) });
  });
  router.use(requireUser(auth, cookie));
  router.post('/', limits.placeOrder, async (req, res) => {
    const input = parse(placeOrderSchema, req.body);
    const key = parse(idempotencyKeySchema, req.headers['idempotency-key']);
    const { order, created } = await orders.place(currentUser(req), input, key, now());
    res.status(created ? 201 : 200).json({ data: order });
  });
  router.get('/', async (req, res) => {
    res.json(await orders.listMine(currentUser(req), parse(myOrdersQuerySchema, req.query), now()));
  });
  router.get('/:id', async (req, res) => {
    res.json({ data: await orders.getMine(currentUser(req), idParam(req, 'id').toHexString(), now()) });
  });
  router.post('/:id/cancel', async (req, res) => {
    res.json({ data: await orders.cancelMine(currentUser(req), idParam(req, 'id').toHexString(), now()) });
  });
  return router;
}
