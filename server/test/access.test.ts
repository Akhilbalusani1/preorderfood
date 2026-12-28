import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, istTime, NOON, PASSWORD, type World } from './helpers.ts';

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
    expect((await http.get('/api/v1/bookings')).body.error.code).toBe('NOT_SIGNED_IN');
  });
});

describe('who can reach what', () => {
  it('asks visitors to sign in and keeps customers out of the back office', async () => {
    const r = await w.restaurant();
    const { http } = await w.signUp();
    const paths = [
      '/manage',
      `/manage/${r._id.toHexString()}/bookings`,
      '/admin/overview',
      '/admin/restaurants',
      '/admin/accounts',
      '/admin/emails',
      '/admin/activity',
    ];
    for (const path of paths) {
      expect((await w.agent().get(`/api/v1${path}`)).status).toBe(401);
      expect((await http.get(`/api/v1${path}`)).status).toBe(403);
    }
    expect((await w.agent().get('/api/v1/bookings')).status).toBe(401);
  });
  it('hides other customers’ bookings', async () => {
    const r = await w.restaurant();
    const [a, b] = [await w.signUp(), await w.signUp()];
    const booking = await w.booked(a.http, r, [[await w.item(r), 1]]);
    expect((await b.http.get(`/api/v1/bookings/${booking.id}`)).status).toBe(404);
    expect((await b.http.post(`/api/v1/bookings/${booking.id}/cancel`)).status).toBe(404);
    expect((await b.http.get('/api/v1/bookings')).body.data).toEqual([]);
  });
  it('limits owners to their own restaurants, for every action', async () => {
    const [mine, other] = [await w.restaurant(), await w.restaurant()];
    const dish = await w.item(other);
    const customer = await w.signUp();
    const booking = await w.booked(customer.http, other, [[dish, 1]]);
    const { http } = await w.signUp('restaurant', [mine._id]);
    const base = `/api/v1/manage/${other._id.toHexString()}`;
    const own = `/api/v1/manage/${mine._id.toHexString()}`;
    const answers = await Promise.all([
      http.get(base),
      http.patch(base).send({ visible: false }),
      http.get(`${base}/bookings`),
      http.get(`${base}/menu`),
      http.post(`${base}/bookings/${booking.id}/status`).send({ to: 'confirmed' }),
      http.patch(`${base}/menu/${dish._id.toHexString()}`).send({ price: 100 }),
      http.delete(`${base}/menu/${dish._id.toHexString()}`),
    ]);
    expect(answers.map((a) => a.status)).toEqual(Array(7).fill(403));
    // Naming another restaurant's records through one's own must fail too.
    expect((await http.post(`${own}/bookings/${booking.id}/status`).send({ to: 'confirmed' })).status).toBe(404);
    expect((await http.patch(`${own}/menu/${dish._id.toHexString()}`).send({ price: 100 })).status).toBe(404);
    expect((await http.get('/api/v1/manage')).body.data).toHaveLength(1);
    expect((await http.get('/api/v1/admin/restaurants')).status).toBe(403);
    expect((await w.book(http, w.bookingBody(mine, [[await w.item(mine), 1]]))).status).toBe(403);
  });
});

describe('running a restaurant', () => {
  it('takes a booking from request to goodbye, refusing skipped steps and early no-shows', async () => {
    const r = await w.restaurant();
    const customer = await w.signUp();
    const { http } = await w.signUp('restaurant', [r._id]);
    const booking = await w.booked(customer.http, r, [[await w.item(r), 1]]);
    const move = (to: string, reason?: string) =>
      http.post(`/api/v1/manage/${r._id.toHexString()}/bookings/${booking.id}/status`).send({ to, reason });
    expect((await move('ready')).body.error.code).toBe('INVALID_TRANSITION');
    for (const to of ['confirmed', 'preparing', 'ready']) expect((await move(to)).body.data.status).toBe(to);
    expect((await move('no_show')).status).toBe(409);
    expect((await customer.http.post(`/api/v1/bookings/${booking.id}/cancel`)).body.error.code).toBe('CANCEL_CLOSED');
    await move('seated');
    expect((await move('completed')).body.data).toMatchObject({
      status: 'completed',
      depositStatus: 'simulated_paid',
      guest: { phone: '+919876543210' },
    });
    expect(await w.database.seatBlocks.countDocuments({ restaurantId: r._id, taken: { $gt: 0 } })).toBe(0);
    expect((await move('cancelled', 'Too late')).status).toBe(409);
    const history = (await customer.http.get(`/api/v1/bookings/${booking.id}`)).body.data.history.map((h: { status: string }) => h.status);
    expect(history).toEqual(['requested', 'confirmed', 'preparing', 'ready', 'seated', 'completed']);
  });
  it('keeps the deposit on a no-show after the arrival time', async () => {
    const r = await w.restaurant();
    const { http } = await w.signUp('restaurant', [r._id]);
    const booking = await w.booked((await w.signUp()).http, r, [[await w.item(r), 1]]);
    const move = (to: string) => http.post(`/api/v1/manage/${r._id.toHexString()}/bookings/${booking.id}/status`).send({ to });
    for (const to of ['confirmed', 'preparing', 'ready']) await move(to);
    w.clock.now = new Date(istTime('13:01'));
    const res = await move('no_show');
    w.clock.now = NOON;
    expect(res.body.data).toMatchObject({ status: 'no_show', depositStatus: 'simulated_kept' });
  });
  it('needs a reason to decline, tells the guest, and frees the reservation', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r, { stock: 2 });
    const customer = await w.signUp();
    const { http } = await w.signUp('restaurant', [r._id]);
    const booking = await w.booked(customer.http, r, [[dish, 2]]);
    const url = `/api/v1/manage/${r._id.toHexString()}/bookings/${booking.id}/status`;
    expect((await http.post(url).send({ to: 'declined' })).body.error.fields).toHaveProperty('reason');
    await http.post(url).send({ to: 'declined', reason: 'Gas is out' });
    const seen = (await customer.http.get(`/api/v1/bookings/${booking.id}`)).body.data;
    expect([seen.status, seen.depositStatus, seen.history.at(-1).reason]).toEqual(['declined', 'simulated_returned', 'Gas is out']);
    expect((await w.database.menuItems.findOne({ _id: dish._id }))!.stock).toBe(2);
  });
  it('lets only one of two people act on the same step', async () => {
    const r = await w.restaurant();
    const { http } = await w.signUp('restaurant', [r._id]);
    const booking = await w.booked((await w.signUp()).http, r, [[await w.item(r), 1]]);
    const url = `/api/v1/manage/${r._id.toHexString()}/bookings/${booking.id}/status`;
    const both = await Promise.all([http.post(url).send({ to: 'confirmed' }), http.post(url).send({ to: 'declined', reason: 'Closing' })]);
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
  });
  it('manages the menu and settings, with validation', async () => {
    const r = await w.restaurant();
    const { http } = await w.signUp('restaurant', [r._id]);
    const base = `/api/v1/manage/${r._id.toHexString()}`;
    const input = { name: 'Poha', description: 'With peanuts', section: 'Breakfast', price: 6_000, diet: 'veg', available: true, stock: null };
    const { body } = await http.post(`${base}/menu`).send(input);
    const patched = await http.patch(`${base}/menu/${body.data.id}`).send({ stock: 3 });
    expect(patched.body.data).toMatchObject({ stock: 3, description: 'With peanuts' });
    for (const bad of [{ price: -1 }, { price: 10.5 }, { archived: true }, {}])
      expect((await http.patch(`${base}/menu/${body.data.id}`).send(bad)).status).toBe(422);
    expect((await http.delete(`${base}/menu/${body.data.id}`)).status).toBe(204);
    expect((await http.get(`${base}/menu`)).body.data).toEqual([]);
    expect((await http.patch(base).send({ seats: 9, holidays: [{ date: '2026-03-12', reason: 'Wedding' }] })).body.data).toMatchObject({
      seats: 9,
      holidays: [{ date: '2026-03-12', reason: 'Wedding' }],
    });
    expect((await http.patch(base).send({ status: 'approved' })).status).toBe(422);
    expect((await http.patch(base).send({ taxRateBps: 0 })).status).toBe(422);
    expect((await http.patch(base).send({ photo: 'https://evil.example/x.png' })).status).toBe(422);
    expect((await http.patch(base).send({ hours: Array(7).fill({ open: 900, close: 600 }) })).status).toBe(422);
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
    expect((await http.get('/api/v1/bookings/not-an-id')).status).toBe(400);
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
