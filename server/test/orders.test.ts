import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, istTime, NOON, type World } from './helpers.ts';

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

const stockOf = async (id: import('mongodb').ObjectId) => (await w.database.menuItems.findOne({ _id: id }))?.stock;
const bookedAt = async (id: import('mongodb').ObjectId) => (await w.database.slots.findOne({ restaurantId: id }))?.booked;

describe('placing an order', () => {
  it('regression: an ordinary order succeeds, with each line at its own price', async () => {
    const r = await w.kitchen();
    const [dosa, tea] = [await w.item(r, { price: 9_500 }), await w.item(r, { price: 3_500 })];
    const { http } = await w.signUp();
    const order = await w.placed(http, r, [
      [dosa, 2],
      [tea, 1],
    ]);
    expect(order).toMatchObject({
      status: 'placed',
      depositStatus: 'simulated_paid',
      bill: { subtotal: 22_500, total: 23_625, deposit: 7_088 },
      canCancel: true,
    });
    expect(order.lines.map((l) => [l.unitPrice, l.lineTotal])).toEqual([
      [9_500, 19_000],
      [3_500, 3_500],
    ]);
    expect(order.number).toMatch(/^[2-9A-Z]{3}-[2-9A-Z]{3}$/);
  });

  it('keeps the receipt unchanged after the menu changes', async () => {
    const r = await w.kitchen();
    const dish = await w.item(r, { name: 'Original', price: 10_000 });
    const { http } = await w.signUp();
    const order = await w.placed(http, r, [[dish, 1]]);
    await w.database.menuItems.updateOne({ _id: dish._id }, { $set: { name: 'Renamed', price: 99_900 } });
    const again = await http.get(`/api/v1/orders/${order.id}`);
    expect(again.body.data.lines[0]).toMatchObject({ name: 'Original', unitPrice: 10_000 });
  });

  it('refuses a tampered or outdated total and reserves nothing', async () => {
    const r = await w.kitchen();
    const dish = await w.item(r, { stock: 5 });
    const { http } = await w.signUp();
    const res = await w.place(http, w.orderBody(r, [[dish, 1]], { expectedTotal: 1 }));
    expect([res.status, res.body.error.code]).toEqual([409, 'PRICE_CHANGED']);
    expect(await stockOf(dish._id)).toBe(5);
    expect(await bookedAt(r._id)).toBe(0);
    expect(await w.database.orders.countDocuments({ restaurantId: r._id })).toBe(0);
  });

  it('refuses client-supplied prices and statuses', async () => {
    const r = await w.kitchen();
    const dish = await w.item(r);
    const { http } = await w.signUp();
    expect((await w.place(http, { ...w.orderBody(r, [[dish, 1]]), status: 'collected' })).status).toBe(422);
    const body = w.orderBody(r, [[dish, 1]]);
    expect((await w.place(http, { ...body, lines: [{ ...body.lines[0], unitPrice: 1 }] })).status).toBe(422);
  });

  it.each([
    ['closed hour', istTime('23:00')],
    ['inside lead time', istTime('12:15')],
    ['past', istTime('11:00')],
    ['off the grid', istTime('13:07')],
    ['too far ahead', istTime('13:00', '2026-03-20')],
  ])('refuses a pickup time that is %s', async (_label, pickupAt) => {
    const r = await w.kitchen();
    const dish = await w.item(r);
    const { http } = await w.signUp();
    const res = await w.place(http, w.orderBody(r, [[dish, 1]], { pickupAt }));
    expect([res.status, res.body.error.code]).toEqual([409, 'SLOT_UNAVAILABLE']);
  });

  it('refuses unavailable, archived and foreign items, and paused or hidden kitchens', async () => {
    const [r, other] = [await w.kitchen(), await w.kitchen()];
    const { http } = await w.signUp();
    for (const dish of [
      await w.item(r, { available: false }),
      await w.item(r, { archived: true }),
      await w.item(other),
      await w.item(r, { stock: 0 }),
    ]) {
      expect((await w.place(http, w.orderBody(r, [[dish, 1]]))).body.error.code).toBe('ITEM_UNAVAILABLE');
    }
    const paused = await w.kitchen({ acceptingOrders: false });
    expect((await w.place(http, w.orderBody(paused, [[await w.item(paused), 1]]))).body.error.code).toBe('KITCHEN_CLOSED');
    const hidden = await w.kitchen({ active: false });
    expect((await w.place(http, w.orderBody(hidden, [[await w.item(hidden), 1]]))).status).toBe(404);
  });
});

describe('races and repeats', () => {
  it('sells the last portion once', async () => {
    const r = await w.kitchen({ slotCapacity: 50 });
    const dish = await w.item(r, { stock: 3 });
    const people = await Promise.all(Array.from({ length: 8 }, () => w.signUp()));
    const results = await Promise.all(people.map(({ http }) => w.place(http, w.orderBody(r, [[dish, 1]]))));
    expect(results.filter((x) => x.status === 201)).toHaveLength(3);
    expect(results.filter((x) => x.body.error?.code === 'ITEM_UNAVAILABLE')).toHaveLength(5);
    expect(await stockOf(dish._id)).toBe(0);
    expect(await bookedAt(r._id)).toBe(3);
  });

  it('fills the last pickup place once and returns the losers’ portions', async () => {
    const r = await w.kitchen({ slotCapacity: 2 });
    const dish = await w.item(r, { stock: 100 });
    const people = await Promise.all(Array.from({ length: 8 }, () => w.signUp()));
    const results = await Promise.all(people.map(({ http }) => w.place(http, w.orderBody(r, [[dish, 1]]))));
    expect(results.filter((x) => x.status === 201)).toHaveLength(2);
    expect(results.filter((x) => x.body.error?.code === 'SLOT_UNAVAILABLE')).toHaveLength(6);
    expect(await stockOf(dish._id)).toBe(98);
    const slots = await w.agent().get(`/api/v1/restaurants/${r.slug}/slots?date=2026-03-10`);
    expect(slots.body.data.find((s: { startsAt: string }) => s.startsAt === istTime('13:00')).full).toBe(true);
  });

  it('creates one order from simultaneous identical submissions, even for the last place', async () => {
    const r = await w.kitchen({ slotCapacity: 1 });
    const dish = await w.item(r, { stock: 1 });
    const { http } = await w.signUp();
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => w.place(http, w.orderBody(r, [[dish, 1]]), key)));
    expect(results.map((x) => x.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(results.map((x) => x.body.data.id)).size).toBe(1);
  });

  it('refuses to reuse a key for a different order, and requires one', async () => {
    const r = await w.kitchen();
    const dish = await w.item(r);
    const { http } = await w.signUp();
    const key = randomUUID();
    await w.place(http, w.orderBody(r, [[dish, 1]]), key);
    expect((await w.place(http, w.orderBody(r, [[dish, 2]]), key)).body.error.code).toBe('KEY_REUSED');
    expect((await http.post('/api/v1/orders').send(w.orderBody(r, [[dish, 1]]))).status).toBe(422);
  });
});

describe('after ordering', () => {
  it('cancels once, returning the portion, the place and the simulated deposit', async () => {
    const r = await w.kitchen();
    const dish = await w.item(r, { stock: 4 });
    const { http } = await w.signUp();
    const order = await w.placed(http, r, [[dish, 3]]);
    expect(await stockOf(dish._id)).toBe(1);
    const results = await Promise.all([1, 2].map(() => http.post(`/api/v1/orders/${order.id}/cancel`)));
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(results.find((x) => x.status === 200)?.body.data).toMatchObject({
      status: 'cancelled',
      depositStatus: 'simulated_returned',
      canCancel: false,
    });
    expect([await stockOf(dish._id), await bookedAt(r._id)]).toEqual([4, 0]);
  });

  it('refuses to cancel within 30 minutes of pickup', async () => {
    const r = await w.kitchen();
    const { http } = await w.signUp();
    const order = await w.placed(http, r, [[await w.item(r), 1]]);
    w.clock.now = new Date(istTime('12:31'));
    const res = await http.post(`/api/v1/orders/${order.id}/cancel`);
    w.clock.now = NOON;
    expect(res.body.error.code).toBe('CANCEL_CLOSED');
  });

  it('pages the history and separates active from past', async () => {
    const r = await w.kitchen({ slotCapacity: 100 });
    const dish = await w.item(r);
    const { http } = await w.signUp();
    for (let i = 0; i < 21; i += 1) await w.placed(http, r, [[dish, 1]]);
    const first = await http.get('/api/v1/orders?view=active');
    const second = await http.get('/api/v1/orders?view=active&page=2');
    expect([first.body.data.length, second.body.data.length, first.body.meta.total]).toEqual([20, 1, 21]);
    expect((await http.get('/api/v1/orders?view=past')).body.data).toEqual([]);
    expect((await http.get('/api/v1/orders?view=everything')).status).toBe(422);
  });
});

describe('browsing', () => {
  it('works signed out, treats search text literally and skips full slots', async () => {
    const r = await w.kitchen({ name: 'Cafe (Real)', cuisine: 'Unique', slotCapacity: 1 });
    const http = w.agent();
    expect((await http.get('/api/v1/restaurants').query({ q: '(real)' })).body.data).toHaveLength(1);
    expect((await http.get('/api/v1/restaurants').query({ q: '.*' })).body.data).toHaveLength(0);
    const { http: buyer } = await w.signUp();
    await w.placed(buyer, r, [[await w.item(r), 1]], { pickupAt: istTime('12:30') });
    const [listed] = (await http.get('/api/v1/restaurants?cuisine=Unique')).body.data;
    expect(listed.nextPickupAt).toBe(istTime('12:45'));
    expect((await http.get(`/api/v1/restaurants/${r.slug}`)).body.data.menu).toHaveLength(1);
    expect((await http.get('/api/v1/restaurants/nope')).status).toBe(404);
  });
});
