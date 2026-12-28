import {
  assignStaffSchema,
  menuItemPatchSchema,
  menuItemSchema,
  pageQuerySchema,
  restaurantPatchSchema,
  restaurantSchema,
  settingsPatchSchema,
  staffOrdersQuerySchema,
  statusChangeSchema,
} from '@pof/shared';
import { Router } from 'express';
import type { AuthService } from '../../services/auth.ts';
import { assertKitchenAccess, type createKitchenService } from '../../services/kitchens.ts';
import type { createOrderService } from '../../services/orders.ts';
import { currentUser, idParam, parse, requireUser, type SessionCookie } from '../middleware.ts';

type Kitchens = ReturnType<typeof createKitchenService>;

export function staffRoutes(
  kitchens: Kitchens,
  orders: ReturnType<typeof createOrderService>,
  auth: AuthService,
  cookie: SessionCookie,
  now: () => Date,
) {
  const router = Router();
  router.use(requireUser(auth, cookie, 'staff', 'admin'));
  // Every route below this line that names a kitchen is checked here, once.
  router.use('/:rid', (req, _res, next) => {
    assertKitchenAccess(currentUser(req), idParam(req, 'rid'));
    next();
  });

  router.get('/', async (req, res) => {
    res.json({ data: await kitchens.mine(currentUser(req)) });
  });
  router.get('/:rid', async (req, res) => {
    res.json({ data: await kitchens.one(idParam(req, 'rid')) });
  });
  router.patch('/:rid', async (req, res) => {
    res.json({ data: await kitchens.updateSettings(currentUser(req), idParam(req, 'rid'), parse(settingsPatchSchema, req.body)) });
  });
  router.get('/:rid/orders', async (req, res) => {
    res.json(await orders.listForKitchen(idParam(req, 'rid'), parse(staffOrdersQuerySchema, req.query)));
  });
  router.post('/:rid/orders/:id/status', async (req, res) => {
    const input = parse(statusChangeSchema, req.body);
    res.json({ data: await orders.changeStatus(currentUser(req), idParam(req, 'rid'), idParam(req, 'id').toHexString(), input, now()) });
  });
  router.get('/:rid/menu', async (req, res) => {
    res.json({ data: await kitchens.menu(idParam(req, 'rid')) });
  });
  router.post('/:rid/menu', async (req, res) => {
    res.status(201).json({ data: await kitchens.addItem(currentUser(req), idParam(req, 'rid'), parse(menuItemSchema, req.body)) });
  });
  router.patch('/:rid/menu/:itemId', async (req, res) => {
    res.json({
      data: await kitchens.updateItem(currentUser(req), idParam(req, 'rid'), idParam(req, 'itemId'), parse(menuItemPatchSchema, req.body)),
    });
  });
  router.delete('/:rid/menu/:itemId', async (req, res) => {
    await kitchens.archiveItem(currentUser(req), idParam(req, 'rid'), idParam(req, 'itemId'));
    res.status(204).end();
  });
  return router;
}

export function adminRoutes(kitchens: Kitchens, auth: AuthService, cookie: SessionCookie) {
  const router = Router();
  router.use(requireUser(auth, cookie, 'admin'));
  router.get('/restaurants', async (req, res) => {
    res.json(await kitchens.allRestaurants(parse(pageQuerySchema, req.query).page));
  });
  router.post('/restaurants', async (req, res) => {
    res.status(201).json({ data: await kitchens.createRestaurant(currentUser(req), parse(restaurantSchema, req.body)) });
  });
  router.patch('/restaurants/:rid', async (req, res) => {
    res.json({ data: await kitchens.updateRestaurant(currentUser(req), idParam(req, 'rid'), parse(restaurantPatchSchema, req.body)) });
  });
  router.get('/restaurants/:rid/staff', async (req, res) => {
    res.json({ data: await kitchens.staffOf(idParam(req, 'rid')) });
  });
  router.post('/restaurants/:rid/staff', async (req, res) => {
    res.status(201).json({ data: await kitchens.assignStaff(currentUser(req), idParam(req, 'rid'), parse(assignStaffSchema, req.body).email) });
  });
  router.delete('/restaurants/:rid/staff/:userId', async (req, res) => {
    await kitchens.removeStaff(currentUser(req), idParam(req, 'rid'), idParam(req, 'userId'));
    res.status(204).end();
  });
  router.get('/activity', async (req, res) => {
    res.json(await kitchens.activity(parse(pageQuerySchema, req.query).page));
  });
  return router;
}
