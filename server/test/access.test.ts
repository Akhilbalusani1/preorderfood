import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, istTime, NOON, PASSWORD, restaurantInput, type World } from './helpers.ts';

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

describe('accounts', () => {
  const person = { name: 'Asha Rao', email: 'Asha@Example.com', phone: '98765 43210', password: PASSWORD };
  it('registers, remembers and signs out', async () => {
    const http = w.agent();
    const res = await http.post('/api/v1/auth/register').send(person);
    expect(res.body.data).toMatchObject({ email: 'asha@example.com', phone: '+919876543210', role: 'customer' });
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Lax/);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|argon/i);
    expect((await http.get('/api/v1/auth/me')).body.data.name).toBe('Asha Rao');
    await http.post('/api/v1/auth/logout');
    expect((await http.get('/api/v1/auth/me')).body.data).toBeNull();
  });
  it('stores neither the password nor the session token', async () => {
    const http = w.agent();
    const res = await http.post('/api/v1/auth/login').send({ email: person.email, password: PASSWORD });
    const token = /pof_session=([^;]+)/.exec(res.headers['set-cookie']![0]!)![1]!;
    const user = await w.database.users.findOne({ email: 'asha@example.com' });
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await w.database.sessions.findOne({ _id: token })).toBeNull();
  });
  it('regression: nobody can register as an admin', async () => {
    const res = await w
      .agent()
      .post('/api/v1/auth/register')
      .send({ ...person, email: 'evil@example.com', role: 'admin' });
    expect(res.status).toBe(422);
    expect(await w.database.users.countDocuments({ email: 'evil@example.com' })).toBe(0);
  });
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const attempts = await Promise.all(
      [
        { email: person.email, password: 'wrong' },
        { email: 'nobody@example.com', password: 'wrong' },
      ].map((body) => w.agent().post('/api/v1/auth/login').send(body)),
    );
    expect(attempts.map((a) => [a.status, a.body.error.message])).toEqual(Array(2).fill([401, 'That email and password do not match.']));
  });
  it('allows one account per email even when requests race', async () => {
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        w
          .agent()
          .post('/api/v1/auth/register')
          .send({ ...person, email: 'race@example.com' }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });
  it('ends every other session when the password changes', async () => {
    const { http, email } = await w.signUp();
    const other = w.agent();
    await other.post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(
      (await http.post('/api/v1/auth/password').send({ currentPassword: 'nope', newPassword: 'another long one' })).body.error.fields,
    ).toHaveProperty('currentPassword');
    expect((await http.post('/api/v1/auth/password').send({ currentPassword: PASSWORD, newPassword: 'another long one' })).status).toBe(204);
    expect((await http.get('/api/v1/auth/me')).body.data).not.toBeNull();
    expect((await other.get('/api/v1/auth/me')).body.data).toBeNull();
  });
  it('refuses an expired session', async () => {
    const { http } = await w.signUp();
    await w.database.sessions.updateMany({}, { $set: { expiresAt: new Date(0) } });
    expect((await http.get('/api/v1/orders')).body.error.code).toBe('NOT_SIGNED_IN');
  });
});

describe('who can reach what', () => {
  it('asks visitors to sign in and keeps customers out of the back office', async () => {
    const r = await w.kitchen();
    const { http } = await w.signUp();
    const paths = ['/staff/restaurants', `/staff/restaurants/${r._id.toHexString()}/orders`, '/admin/restaurants', '/admin/activity'];
    for (const path of paths) {
      expect((await w.agent().get(`/api/v1${path}`)).status).toBe(401);
      expect((await http.get(`/api/v1${path}`)).status).toBe(403);
    }
    expect((await w.agent().get('/api/v1/orders')).status).toBe(401);
  });
  it('hides other customers’ orders', async () => {
    const r = await w.kitchen();
    const [a, b] = [await w.signUp(), await w.signUp()];
    const order = await w.placed(a.http, r, [[await w.item(r), 1]]);
    expect((await b.http.get(`/api/v1/orders/${order.id}`)).status).toBe(404);
    expect((await b.http.post(`/api/v1/orders/${order.id}/cancel`)).status).toBe(404);
    expect((await b.http.get('/api/v1/orders')).body.data).toEqual([]);
  });
  it('limits staff to their own kitchens, for every action', async () => {
    const [mine, other] = [await w.kitchen(), await w.kitchen()];
    const dish = await w.item(other);
    const customer = await w.signUp();
    const order = await w.placed(customer.http, other, [[dish, 1]]);
    const { http } = await w.signUp('staff', [mine._id]);
    const base = `/api/v1/staff/restaurants/${other._id.toHexString()}`;
    const own = `/api/v1/staff/restaurants/${mine._id.toHexString()}`;
    const answers = await Promise.all([
      http.get(base),
      http.patch(base).send({ acceptingOrders: false }),
      http.get(`${base}/orders`),
      http.get(`${base}/menu`),
      http.post(`${base}/orders/${order.id}/status`).send({ to: 'accepted' }),
      http.patch(`${base}/menu/${dish._id.toHexString()}`).send({ price: 100 }),
      http.delete(`${base}/menu/${dish._id.toHexString()}`),
    ]);
    expect(answers.map((a) => a.status)).toEqual(Array(7).fill(403));
    // Naming another kitchen's records through one's own kitchen must fail too.
    expect((await http.post(`${own}/orders/${order.id}/status`).send({ to: 'accepted' })).status).toBe(404);
    expect((await http.patch(`${own}/menu/${dish._id.toHexString()}`).send({ price: 100 })).status).toBe(404);
    expect((await http.get('/api/v1/staff/restaurants')).body.data).toHaveLength(1);
    expect((await http.get('/api/v1/admin/restaurants')).status).toBe(403);
    expect((await w.place(http, w.orderBody(mine, [[await w.item(mine), 1]]))).status).toBe(403);
  });
});

describe('kitchen work', () => {
  it('takes an order to collection, refusing skipped steps and early no-shows', async () => {
    const r = await w.kitchen();
    const customer = await w.signUp();
    const { http } = await w.signUp('staff', [r._id]);
    const order = await w.placed(customer.http, r, [[await w.item(r), 1]]);
    const move = (to: string, reason?: string) =>
      http.post(`/api/v1/staff/restaurants/${r._id.toHexString()}/orders/${order.id}/status`).send({ to, reason });
    expect((await move('ready')).body.error.code).toBe('INVALID_TRANSITION');
    for (const to of ['accepted', 'preparing', 'ready']) expect((await move(to)).body.data.status).toBe(to);
    expect((await move('no_show')).status).toBe(409);
    expect((await customer.http.post(`/api/v1/orders/${order.id}/cancel`)).body.error.code).toBe('CANCEL_CLOSED');
    expect((await move('collected')).body.data).toMatchObject({
      status: 'collected',
      depositStatus: 'simulated_paid',
      customer: { phone: '+919876543210' },
    });
    expect((await move('cancelled', 'Too late')).status).toBe(409);
    const history = (await customer.http.get(`/api/v1/orders/${order.id}`)).body.data.history.map((h: { status: string }) => h.status);
    expect(history).toEqual(['placed', 'accepted', 'preparing', 'ready', 'collected']);
  });
  it('keeps the deposit on a no-show after the pickup time', async () => {
    const r = await w.kitchen();
    const { http } = await w.signUp('staff', [r._id]);
    const order = await w.placed((await w.signUp()).http, r, [[await w.item(r), 1]]);
    const move = (to: string) => http.post(`/api/v1/staff/restaurants/${r._id.toHexString()}/orders/${order.id}/status`).send({ to });
    for (const to of ['accepted', 'preparing', 'ready']) await move(to);
    w.clock.now = new Date(istTime('13:01'));
    const res = await move('no_show');
    w.clock.now = NOON;
    expect(res.body.data).toMatchObject({ status: 'no_show', depositStatus: 'simulated_kept' });
  });
  it('needs a reason to decline, tells the customer, and frees the reservation', async () => {
    const r = await w.kitchen();
    const dish = await w.item(r, { stock: 2 });
    const customer = await w.signUp();
    const { http } = await w.signUp('staff', [r._id]);
    const order = await w.placed(customer.http, r, [[dish, 2]]);
    const url = `/api/v1/staff/restaurants/${r._id.toHexString()}/orders/${order.id}/status`;
    expect((await http.post(url).send({ to: 'declined' })).body.error.fields).toHaveProperty('reason');
    await http.post(url).send({ to: 'declined', reason: 'Gas is out' });
    const seen = (await customer.http.get(`/api/v1/orders/${order.id}`)).body.data;
    expect([seen.status, seen.depositStatus, seen.history.at(-1).reason]).toEqual(['declined', 'simulated_returned', 'Gas is out']);
    expect((await w.database.menuItems.findOne({ _id: dish._id }))!.stock).toBe(2);
  });
  it('lets only one of two staff act on the same step', async () => {
    const r = await w.kitchen();
    const { http } = await w.signUp('staff', [r._id]);
    const order = await w.placed((await w.signUp()).http, r, [[await w.item(r), 1]]);
    const url = `/api/v1/staff/restaurants/${r._id.toHexString()}/orders/${order.id}/status`;
    const both = await Promise.all([http.post(url).send({ to: 'accepted' }), http.post(url).send({ to: 'declined', reason: 'Closing' })]);
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
  });
  it('manages the menu and settings, with validation', async () => {
    const r = await w.kitchen();
    const { http } = await w.signUp('staff', [r._id]);
    const base = `/api/v1/staff/restaurants/${r._id.toHexString()}`;
    const input = { name: 'Poha', description: 'With peanuts', section: 'Breakfast', price: 6_000, diet: 'veg', available: true, stock: null };
    const { body } = await http.post(`${base}/menu`).send(input);
    const patched = await http.patch(`${base}/menu/${body.data.id}`).send({ stock: 3 });
    expect(patched.body.data).toMatchObject({ stock: 3, description: 'With peanuts' });
    for (const bad of [{ price: -1 }, { price: 10.5 }, { archived: true }, {}])
      expect((await http.patch(`${base}/menu/${body.data.id}`).send(bad)).status).toBe(422);
    expect((await http.delete(`${base}/menu/${body.data.id}`)).status).toBe(204);
    expect((await http.get(`${base}/menu`)).body.data).toEqual([]);
    expect((await http.patch(base).send({ acceptingOrders: false, slotCapacity: 9 })).body.data).toMatchObject({
      acceptingOrders: false,
      slotCapacity: 9,
    });
    expect((await http.patch(base).send({ active: false })).status).toBe(422);
    expect((await http.patch(base).send({ hours: Array(7).fill({ open: 900, close: 600 }) })).status).toBe(422);
  });
});

describe('administration', () => {
  it('creates a paused kitchen, assigns and removes staff, and logs it', async () => {
    const admin = await w.signUp('admin');
    const helper = await w.signUp();
    const created = await admin.http.post('/api/v1/admin/restaurants').send(restaurantInput);
    expect(created.body.data).toMatchObject({ slug: 'new-place', acceptingOrders: false, active: true });
    expect((await admin.http.post('/api/v1/admin/restaurants').send(restaurantInput)).body.error.code).toBe('SLUG_TAKEN');
    const staffUrl = `/api/v1/admin/restaurants/${created.body.data.id}/staff`;
    expect((await admin.http.post(staffUrl).send({ email: 'missing@example.com' })).status).toBe(404);
    expect((await admin.http.post(staffUrl).send({ email: admin.email })).status).toBe(409);
    await admin.http.post(staffUrl).send({ email: helper.email });
    expect((await helper.http.get('/api/v1/staff/restaurants')).body.data).toHaveLength(1);
    expect((await admin.http.delete(`${staffUrl}/${helper.id}`)).status).toBe(204);
    expect((await helper.http.get('/api/v1/staff/restaurants')).status).toBe(403);
    expect((await helper.http.get('/api/v1/auth/me')).body.data.role).toBe('customer');
    await admin.http.patch(`/api/v1/admin/restaurants/${created.body.data.id}`).send({ active: false });
    expect((await w.agent().get('/api/v1/restaurants/new-place')).status).toBe(404);
    const actions = (await admin.http.get('/api/v1/admin/activity')).body.data.map((e: { action: string }) => e.action);
    expect(actions.slice(0, 4)).toEqual(['kitchen.update', 'staff.remove', 'staff.assign', 'kitchen.create']);
  });
});

describe('hostile requests', () => {
  it('regression: refuses writes from other sites and never sends CORS headers', async () => {
    const res = await request(w.app).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send({ email: 'a@example.com', password: 'x' });
    expect(res.body.error.code).toBe('BAD_ORIGIN');
    expect((await request(w.app).post('/api/v1/auth/logout')).status).toBe(403);
    const read = await request(w.app).get('/api/v1/restaurants').set('Origin', 'https://evil.example');
    expect(read.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('refuses operator injection, bad ids, bad JSON, wrong types and huge bodies', async () => {
    const { http } = await w.signUp();
    expect((await http.post('/api/v1/auth/login').send({ email: { $ne: null }, password: { $ne: null } })).status).toBe(422);
    expect((await http.get('/api/v1/restaurants?q[$ne]=x')).status).toBe(422);
    expect((await http.get('/api/v1/orders/not-an-id')).status).toBe(400);
    expect((await http.post('/api/v1/auth/login').type('json').send('{bad')).status).toBe(400);
    expect((await http.post('/api/v1/auth/login').type('form').send('email=a')).status).toBe(400);
    expect((await http.post('/api/v1/auth/login').send({ email: 'x'.repeat(40_000) })).status).toBe(413);
    expect((await http.get('/api/v1/restaurants/%E0%A4%A')).status).toBe(400);
  });
  it('sends security headers, never caches API answers and hides the framework', async () => {
    const res = await request(w.app).get('/api/v1/restaurants');
    expect(res.headers).toMatchObject({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
  it('regression: limits repeated sign-in failures per account', async () => {
    const strict = await createWorld({ limitMultiplier: 1 });
    const { email } = await strict.signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 10; i += 1) statuses.push((await strict.agent().post('/api/v1/auth/login').send({ email, password: 'wrong' })).status);
    expect(statuses).toEqual([...Array(8).fill(401), 429, 429]);
    await strict.close();
  });
});
