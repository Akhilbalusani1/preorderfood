import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, istTime, NOON, type World } from './helpers.ts';

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

const stockOf = async (id: import('mongodb').ObjectId) => (await w.database.menuItems.findOne({ _id: id }))?.stock;
/** Seats held in the first quarter-hour of the visit, and in every quarter-hour that holds any. */
const seatsAt = async (id: import('mongodb').ObjectId, time = '13:00') =>
  (await w.database.seatBlocks.findOne({ _id: `${id.toHexString()}:${istTime(time)}` }))?.taken ?? 0;
const blocksHeld = (id: import('mongodb').ObjectId) => w.database.seatBlocks.countDocuments({ restaurantId: id, taken: { $gt: 0 } });

describe('booking a table with food', () => {
  it('regression: an ordinary booking succeeds, with each line at its own price', async () => {
    const r = await w.restaurant();
    const [dosa, tea] = [await w.item(r, { price: 9_500 }), await w.item(r, { price: 3_500 })];
    const { http } = await w.signUp();
    const booking = await w.booked(http, r, [
      [dosa, 2],
      [tea, 1],
    ]);
    expect(booking).toMatchObject({
      status: 'requested',
      party: 2,
      arrivalAt: istTime('13:00'),
      cookAt: istTime('12:30'),
      depositStatus: 'simulated_paid',
      bill: { subtotal: 22_500, total: 23_625, deposit: 7_088 },
      canCancel: true,
    });
    expect(booking.lines.map((l) => [l.unitPrice, l.lineTotal])).toEqual([
      [9_500, 19_000],
      [3_500, 3_500],
    ]);
    expect(booking.number).toMatch(/^[2-9A-Z]{3}-[2-9A-Z]{3}$/);
  });

  it('keeps the receipt unchanged after the menu changes', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r, { name: 'Original', price: 10_000 });
    const { http } = await w.signUp();
    const booking = await w.booked(http, r, [[dish, 1]]);
    await w.database.menuItems.updateOne({ _id: dish._id }, { $set: { name: 'Renamed', price: 99_900 } });
    const again = await http.get(`/api/v1/bookings/${booking.id}`);
    expect(again.body.data.lines[0]).toMatchObject({ name: 'Original', unitPrice: 10_000 });
  });

  it('refuses a tampered or outdated total and reserves nothing', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r, { stock: 5 });
    const { http } = await w.signUp();
    const res = await w.book(http, w.bookingBody(r, [[dish, 1]], { expectedTotal: 1 }));
    expect([res.status, res.body.error.code]).toEqual([409, 'PRICE_CHANGED']);
    expect(await stockOf(dish._id)).toBe(5);
    expect(await seatsAt(r._id)).toBe(0);
    expect(await w.database.bookings.countDocuments({ restaurantId: r._id })).toBe(0);
  });

  it('refuses client-supplied prices and statuses', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r);
    const { http } = await w.signUp();
    expect((await w.book(http, { ...w.bookingBody(r, [[dish, 1]]), status: 'completed' })).status).toBe(422);
    const body = w.bookingBody(r, [[dish, 1]]);
    expect((await w.book(http, { ...body, lines: [{ ...body.lines[0], unitPrice: 1 }] })).status).toBe(422);
  });

  it.each([
    ['closed hour', istTime('23:00')],
    ['too close to closing', istTime('21:15')],
    ['sooner than the food can cook', istTime('12:15')],
    ['past', istTime('11:00')],
    ['off the grid', istTime('13:07')],
    ['too far ahead', istTime('13:00', '2026-03-20')],
  ])('refuses an arrival time that is %s', async (_label, arrivalAt) => {
    const r = await w.restaurant();
    const dish = await w.item(r);
    const { http } = await w.signUp();
    const res = await w.book(http, w.bookingBody(r, [[dish, 1]], { arrivalAt }));
    expect([res.status, res.body.error.code]).toEqual([409, 'SLOT_UNAVAILABLE']);
  });

  it('refuses unavailable, archived and foreign items, and hidden, pending or suspended restaurants', async () => {
    const [r, other] = [await w.restaurant(), await w.restaurant()];
    const { http } = await w.signUp();
    for (const dish of [
      await w.item(r, { available: false }),
      await w.item(r, { archived: true }),
      await w.item(other),
      await w.item(r, { stock: 0 }),
    ]) {
      expect((await w.book(http, w.bookingBody(r, [[dish, 1]]))).body.error.code).toBe('ITEM_UNAVAILABLE');
    }
    for (const closed of [{ visible: false }, { status: 'pending' }, { status: 'declined' }, { status: 'suspended' }] as const) {
      const place = await w.restaurant(closed);
      expect((await w.book(http, w.bookingBody(place, [[await w.item(place), 1]]))).status).toBe(404);
      expect((await w.agent().get(`/api/v1/restaurants/${place.slug}`)).status).toBe(404);
    }
  });
});

describe('races and repeats', () => {
  it('sells the last portion once', async () => {
    const r = await w.restaurant({ seats: 100 });
    const dish = await w.item(r, { stock: 3 });
    const people = await Promise.all(Array.from({ length: 8 }, () => w.signUp()));
    const results = await Promise.all(people.map(({ http }) => w.book(http, w.bookingBody(r, [[dish, 1]]))));
    expect(results.filter((x) => x.status === 201)).toHaveLength(3);
    expect(results.filter((x) => x.body.error?.code === 'ITEM_UNAVAILABLE')).toHaveLength(5);
    expect(await stockOf(dish._id)).toBe(0);
    expect(await seatsAt(r._id)).toBe(6);
  });

  it('fills the last seats once and returns the losers’ portions', async () => {
    const r = await w.restaurant({ seats: 5 });
    const dish = await w.item(r, { stock: 100 });
    const people = await Promise.all(Array.from({ length: 8 }, () => w.signUp()));
    const results = await Promise.all(people.map(({ http }) => w.book(http, w.bookingBody(r, [[dish, 1]]))));
    expect(results.filter((x) => x.status === 201)).toHaveLength(2);
    expect(results.filter((x) => x.body.error?.code === 'SLOT_UNAVAILABLE')).toHaveLength(6);
    expect(await stockOf(dish._id)).toBe(98);
    const slots = await w.agent().get(`/api/v1/restaurants/${r.slug}/slots?date=2026-03-10&party=2`);
    expect(slots.body.data.find((s: { startsAt: string }) => s.startsAt === istTime('13:00')).full).toBe(true);
    const single = await w.agent().get(`/api/v1/restaurants/${r.slug}/slots?date=2026-03-10&party=1`);
    expect(single.body.data.find((s: { startsAt: string }) => s.startsAt === istTime('13:00')).full).toBe(false);
  });

  it('creates one booking from simultaneous identical submissions, even for the last seats', async () => {
    const r = await w.restaurant({ seats: 2 });
    const dish = await w.item(r, { stock: 1 });
    const { http } = await w.signUp();
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => w.book(http, w.bookingBody(r, [[dish, 1]]), key)));
    expect(results.map((x) => x.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(results.map((x) => x.body.data.id)).size).toBe(1);
  });

  it('refuses to reuse a key for a different booking, and requires one', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r);
    const { http } = await w.signUp();
    const key = randomUUID();
    await w.book(http, w.bookingBody(r, [[dish, 1]]), key);
    expect((await w.book(http, w.bookingBody(r, [[dish, 2]]), key)).body.error.code).toBe('KEY_REUSED');
    expect((await http.post('/api/v1/bookings').send(w.bookingBody(r, [[dish, 1]]))).status).toBe(422);
  });
});

describe('after booking', () => {
  it('cancels once, returning the portion, the seats and the simulated deposit', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r, { stock: 4 });
    const { http } = await w.signUp();
    const booking = await w.booked(http, r, [[dish, 3]]);
    expect(await stockOf(dish._id)).toBe(1);
    const results = await Promise.all([1, 2].map(() => http.post(`/api/v1/bookings/${booking.id}/cancel`)));
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(results.find((x) => x.status === 200)?.body.data).toMatchObject({
      status: 'cancelled',
      depositStatus: 'simulated_returned',
      canCancel: false,
    });
    expect([await stockOf(dish._id), await blocksHeld(r._id)]).toEqual([4, 0]);
  });

  it('refuses to cancel within 30 minutes of arrival', async () => {
    const r = await w.restaurant();
    const { http } = await w.signUp();
    const booking = await w.booked(http, r, [[await w.item(r), 1]]);
    w.clock.now = new Date(istTime('12:31'));
    const res = await http.post(`/api/v1/bookings/${booking.id}/cancel`);
    w.clock.now = NOON;
    expect(res.body.error.code).toBe('CANCEL_CLOSED');
  });

  it('pages the history and separates active from past', async () => {
    const r = await w.restaurant({ seats: 100 });
    const dish = await w.item(r);
    const { http } = await w.signUp();
    for (let i = 0; i < 21; i += 1) await w.booked(http, r, [[dish, 1]]);
    const first = await http.get('/api/v1/bookings?view=active');
    const second = await http.get('/api/v1/bookings?view=active&page=2');
    expect([first.body.data.length, second.body.data.length, first.body.meta.total]).toEqual([20, 1, 21]);
    expect((await http.get('/api/v1/bookings?view=past')).body.data).toEqual([]);
    expect((await http.get('/api/v1/bookings?view=everything')).status).toBe(422);
  });
});

describe('seats', () => {
  it('holds them for the whole visit, so overlapping parties share the room and later ones reuse it', async () => {
    const r = await w.restaurant({ seats: 4 });
    const dish = await w.item(r);
    const { http } = await w.signUp();
    const at = (time: string, party: number) => w.book(http, w.bookingBody(r, [[dish, 1]], { arrivalAt: istTime(time), party }));
    expect((await at('13:00', 3)).status).toBe(201);
    expect(await blocksHeld(r._id)).toBe(6);
    expect((await at('14:15', 2)).body.error.code).toBe('SLOT_UNAVAILABLE');
    expect((await at('14:15', 1)).status).toBe(201);
    expect((await at('14:30', 3)).status).toBe(201);
    expect((await at('16:00', 5)).body.error.code).toBe('SLOT_UNAVAILABLE');
    expect((await at('16:00', 0)).status).toBe(422);
  });
  it('is closed on a holiday and says why', async () => {
    const r = await w.restaurant({ holidays: [{ date: '2026-03-10', reason: 'Holi' }] });
    const { http } = await w.signUp();
    expect((await w.book(http, w.bookingBody(r, [[await w.item(r), 1]]))).body.error.code).toBe('SLOT_UNAVAILABLE');
    const seen = (await w.agent().get(`/api/v1/restaurants/${r.slug}`)).body.data;
    expect(seen.holidays).toEqual([{ date: '2026-03-10', reason: 'Holi' }]);
    expect(seen.nextArrivalAt).toBe(istTime('11:00', '2026-03-11'));
  });
});

describe('changing the time', () => {
  async function scene(seats = 12) {
    const r = await w.restaurant({ seats });
    const guest = await w.signUp();
    const owner = await w.signUp('restaurant', [r._id]);
    const dish = await w.item(r);
    const booking = await w.booked(guest.http, r, [[dish, 1]]);
    const ask = (time: string, date?: string) => guest.http.post(`/api/v1/bookings/${booking.id}/time`).send({ arrivalAt: istTime(time, date) });
    const answer = (accept: boolean) => owner.http.post(w.manage(r, `/bookings/${booking.id}/time`)).send({ accept });
    return { r, guest, owner, dish, booking, ask, answer };
  }
  it('moves only when the restaurant agrees, and the seats move with it', async () => {
    const { r, guest, booking, ask, answer } = await scene();
    expect((await ask('13:30')).body.data).toMatchObject({ arrivalAt: istTime('13:00'), requestedArrivalAt: istTime('13:30') });
    expect(await seatsAt(r._id, '13:00')).toBe(2);
    expect((await answer(true)).body.data).toMatchObject({ arrivalAt: istTime('13:30'), requestedArrivalAt: null, cookAt: istTime('13:00') });
    expect([await seatsAt(r._id, '13:00'), await seatsAt(r._id, '13:30'), await blocksHeld(r._id)]).toEqual([0, 2, 6]);
    expect((await answer(true)).body.error.code).toBe('INVALID_TRANSITION');
    const talk = (await guest.http.get(`/api/v1/bookings/${booking.id}/messages`)).body.data;
    expect(talk.map((m: { from: string }) => m.from)).toEqual(['system', 'system']);
    expect(talk[1].text).toContain('agreed');
  });
  it('keeps the old time when the restaurant says no', async () => {
    const { r, booking, guest, ask, answer } = await scene();
    await ask('14:00');
    expect((await answer(false)).body.data).toMatchObject({ arrivalAt: istTime('13:00'), requestedArrivalAt: null });
    expect((await guest.http.get(`/api/v1/bookings/${booking.id}`)).body.data.unread).toBe(1);
    expect(await seatsAt(r._id, '13:00')).toBe(2);
  });
  it('lets someone running late ask for a time the kitchen would not offer a new guest', async () => {
    const { ask } = await scene();
    w.clock.now = new Date(istTime('12:50'));
    const [late, early] = [await ask('13:15'), await ask('12:45')];
    w.clock.now = NOON;
    expect([late.status, early.body.error.code]).toEqual([200, 'SLOT_UNAVAILABLE']);
    expect((await ask('12:15')).body.error.code).toBe('SLOT_UNAVAILABLE');
    expect((await ask('13:00')).status).toBe(422);
    expect((await ask('23:00')).body.error.code).toBe('SLOT_UNAVAILABLE');
  });
  it('refuses a move into a full room and leaves the booking as it was', async () => {
    const { r, booking, guest, dish, ask, answer } = await scene(4);
    const other = await w.signUp();
    await w.booked(other.http, r, [[dish, 1]], { arrivalAt: istTime('14:45'), party: 4 });
    await ask('14:00');
    expect((await answer(true)).body.error.code).toBe('SLOT_UNAVAILABLE');
    expect((await guest.http.get(`/api/v1/bookings/${booking.id}`)).body.data.arrivalAt).toBe(istTime('13:00'));
    expect([await seatsAt(r._id, '13:00'), await seatsAt(r._id, '14:45')]).toEqual([2, 4]);
  });
});

describe('talking to each other', () => {
  it('carries messages both ways, counts unread ones and stays private', async () => {
    const r = await w.restaurant();
    const guest = await w.signUp();
    const owner = await w.signUp('restaurant', [r._id]);
    const booking = await w.booked(guest.http, r, [[await w.item(r), 1]]);
    const mine = `/api/v1/bookings/${booking.id}`;
    const theirs = w.manage(r, `/bookings/${booking.id}`);
    expect((await guest.http.post(`${mine}/messages`).send({ text: '  Window seat please  ' })).body.data).toMatchObject({
      from: 'guest',
      text: 'Window seat please',
    });
    expect((await owner.http.get(w.manage(r, '/bookings'))).body.data[0].unread).toBe(1);
    await owner.http.post(`${theirs}/read`);
    expect((await owner.http.get(w.manage(r, '/bookings'))).body.data[0].unread).toBe(0);
    await owner.http.post(`${theirs}/messages`).send({ text: 'Done' });
    expect((await guest.http.get(mine)).body.data.unread).toBe(1);
    expect((await guest.http.get(`${mine}/messages`)).body.data.map((m: { author: string }) => m.author)).toEqual([expect.any(String), r.name]);
    for (const text of ['', '   ', 'x'.repeat(501)]) expect((await guest.http.post(`${mine}/messages`).send({ text })).status).toBe(422);

    const stranger = await w.signUp();
    const rival = await w.signUp('restaurant', [(await w.restaurant())._id]);
    expect((await stranger.http.get(`${mine}/messages`)).status).toBe(404);
    expect((await stranger.http.post(`${mine}/messages`).send({ text: 'hi' })).status).toBe(404);
    expect((await rival.http.get(`${theirs}/messages`)).status).toBe(403);
  });
  it('closes a day after the visit', async () => {
    const r = await w.restaurant();
    const guest = await w.signUp();
    const booking = await w.booked(guest.http, r, [[await w.item(r), 1]]);
    await guest.http.post(`/api/v1/bookings/${booking.id}/cancel`);
    const send = () => guest.http.post(`/api/v1/bookings/${booking.id}/messages`).send({ text: 'Hello' });
    expect((await send()).status).toBe(201);
    w.clock.now = new Date(istTime('13:01', '2026-03-11'));
    const late = await send();
    w.clock.now = NOON;
    expect(late.body.error.code).toBe('CHAT_CLOSED');
  });
  it('reaches every waiting guest at once in an emergency', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r);
    const guests = [await w.signUp(), await w.signUp()];
    const bookings = [];
    for (const g of guests) bookings.push(await w.booked(g.http, r, [[dish, 1]]));
    await guests[1]!.http.post(`/api/v1/bookings/${bookings[1]!.id}/cancel`);
    const owner = await w.signUp('restaurant', [r._id]);
    expect((await owner.http.post(w.manage(r, '/broadcast')).send({ text: 'We have a power cut' })).body.data).toEqual({ sent: 1 });
    expect((await guests[0]!.http.get(`/api/v1/bookings/${bookings[0]!.id}/messages`)).body.data).toHaveLength(1);
  });
});

describe('browsing', () => {
  it('works signed out, treats search text literally and skips full times', async () => {
    const r = await w.restaurant({ name: 'Cafe (Real)', cuisine: 'Unique', seats: 3 });
    const http = w.agent();
    expect((await http.get('/api/v1/restaurants').query({ q: '(real)' })).body.data).toHaveLength(1);
    expect((await http.get('/api/v1/restaurants').query({ q: '.*' })).body.data).toHaveLength(0);
    const { http: buyer } = await w.signUp();
    await w.booked(buyer, r, [[await w.item(r), 1]], { arrivalAt: istTime('12:30') });
    const [listed] = (await http.get('/api/v1/restaurants?cuisine=Unique')).body.data;
    // The 12:30 party keeps its seats for 90 minutes.
    expect(listed.nextArrivalAt).toBe(istTime('14:00'));
    expect((await http.get(`/api/v1/restaurants/${r.slug}`)).body.data.menu).toHaveLength(1);
    expect((await http.get('/api/v1/restaurants/nope')).status).toBe(404);
  });
});
