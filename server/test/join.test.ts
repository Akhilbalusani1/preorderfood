import type { LiveEvent, LiveFeed } from '@pof/shared';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.ts';
import { createWorld, istTime, joinInput, ORIGIN, PASSWORD, type World } from './helpers.ts';

let w: World;
const delivered: { to: string; subject: string; text: string }[] = [];
let mailDown = false;
beforeAll(async () => {
  w = await createWorld({
    deliver: async (mail) => {
      if (mailDown) throw Object.assign(new Error('secret-smtp-detail'), { code: 'ECONNECTION' });
      delivered.push(mail);
    },
  });
});
afterAll(() => w.close());

const ownerNamed = (n: string) => ({ ...joinInput, owner: { ...joinInput.owner, email: `${n}@appam.co.in` } });
async function join(name: string) {
  const agent = w.agent();
  const res = await agent.post('/api/v1/auth/join').send(ownerNamed(name));
  expect(res.status).toBe(201);
  const [place] = (await agent.get('/api/v1/manage')).body.data;
  return { http: agent, place, base: `/api/v1/manage/${place.id}` };
}
const listed = async (slug: string) => (await w.agent().get(`/api/v1/restaurants/${slug}`)).status === 200;

describe('a restaurant signs up', () => {
  it('emails the admin, stays hidden until accepted, then opens to customers', async () => {
    const owner = await join('first');
    expect(owner.place).toMatchObject({ status: 'pending', slug: 'the-appam-table', seats: 30 });
    await expect.poll(() => delivered.map((m) => m.to)).toEqual(expect.arrayContaining(['boss@real.co.in', 'first@appam.co.in']));
    const toAdmin = delivered.find((m) => m.to === 'boss@real.co.in')!;
    for (const detail of ['The Appam Table', '19, 27th Main Road', '+919845000107', 'Lakshmi Menon', 'first@appam.co.in', '/admin/requests'])
      expect(toAdmin.text).toContain(detail);
    expect(toAdmin.text).not.toContain(PASSWORD);

    // The owner can prepare the menu while waiting.
    const dish = { name: 'Appam', description: '', section: 'Mains', price: 9_000, diet: 'veg', available: true, stock: null };
    expect((await owner.http.post(`${owner.base}/menu`).send(dish)).status).toBe(201);
    expect(await listed('the-appam-table')).toBe(false);

    const admin = await w.signUp('admin');
    const waiting = (await admin.http.get('/api/v1/admin/restaurants?status=pending')).body.data;
    expect(waiting).toHaveLength(1);
    expect(waiting[0].people[0]).toMatchObject({ email: 'first@appam.co.in', phone: '+919876543210' });
    const url = `/api/v1/admin/restaurants/${owner.place.id}`;
    // The admin can correct details before accepting.
    expect((await admin.http.patch(url).send({ area: 'HSR Sector 2' })).body.data.area).toBe('HSR Sector 2');
    expect((await admin.http.post(`${url}/review`).send({ decision: 'approve' })).body.data.status).toBe('approved');
    expect((await admin.http.post(`${url}/review`).send({ decision: 'decline', note: 'Too late' })).status).toBe(409);
    expect(await listed('the-appam-table')).toBe(true);
    await expect.poll(() => delivered.at(-1)).toMatchObject({ to: 'first@appam.co.in', subject: 'The Appam Table is live on PreOrderFood' });
    const actions = (await admin.http.get('/api/v1/admin/activity')).body.data.map((e: { action: string }) => e.action);
    expect(actions.slice(0, 3)).toEqual(['restaurant.approve', 'restaurant.update', 'menu.add']);
  });

  it('can be declined with a reason, corrected and sent again', async () => {
    const owner = await join('second');
    expect(owner.place.slug).toMatch(/^the-appam-table-\w+$/);
    const admin = await w.signUp('admin');
    const review = (body: object) => admin.http.post(`/api/v1/admin/restaurants/${owner.place.id}/review`).send(body);
    expect((await review({ decision: 'decline' })).body.error.fields).toHaveProperty('note');
    await review({ decision: 'decline', note: 'The address is incomplete' });
    expect((await owner.http.get(owner.base)).body.data).toMatchObject({ status: 'declined', reviewNote: 'The address is incomplete' });
    expect((await owner.http.patch(owner.base).send({ address: '19, 27th Main Road, Sector 2' })).status).toBe(200);
    expect((await owner.http.post(`${owner.base}/resubmit`)).body.data).toMatchObject({ status: 'pending', reviewNote: '' });
    expect((await owner.http.post(`${owner.base}/resubmit`)).status).toBe(409);
  });

  it('cannot approve itself, or change checked details afterwards', async () => {
    const owner = await join('third');
    expect((await owner.http.patch(owner.base).send({ status: 'approved' })).status).toBe(422);
    expect((await owner.http.post(`/api/v1/admin/restaurants/${owner.place.id}/review`).send({ decision: 'approve' })).status).toBe(403);
    const admin = await w.signUp('admin');
    await admin.http.post(`/api/v1/admin/restaurants/${owner.place.id}/review`).send({ decision: 'approve' });
    expect((await owner.http.patch(owner.base).send({ name: 'Something Else' })).status).toBe(409);
    expect((await owner.http.patch(owner.base).send({ name: owner.place.name, description: 'New words' })).status).toBe(200);
    expect((await admin.http.patch(`/api/v1/admin/restaurants/${owner.place.id}`).send({ name: 'Something Else' })).status).toBe(200);
  });

  it('refuses bad details and used emails, creating nothing', async () => {
    const before = await w.database.restaurants.countDocuments();
    const agent = w.agent();
    const bad = { ...ownerNamed('bad'), restaurant: { ...joinInput.restaurant, licence: '123', seats: 0 } };
    const res = await agent.post('/api/v1/auth/join').send(bad);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['restaurant.licence', 'restaurant.seats']);
    expect((await agent.post('/api/v1/auth/join').send({ ...ownerNamed('sly'), status: 'approved' })).status).toBe(422);
    expect((await agent.post('/api/v1/auth/join').send(ownerNamed('first'))).body.error.code).toBe('EMAIL_TAKEN');
    expect(await w.database.restaurants.countDocuments()).toBe(before);
    expect(await w.database.users.countDocuments({ email: { $in: ['bad@appam.co.in', 'sly@appam.co.in'] } })).toBe(0);
  });

  it('still works when email is down, and the admin can send it later', async () => {
    mailDown = true;
    await join('fourth');
    const admin = await w.signUp('admin');
    const inbox = async () => (await admin.http.get('/api/v1/admin/emails')).body.data as { id: string; to: string; state: string }[];
    await expect.poll(async () => (await inbox()).find((m) => m.to === 'fourth@appam.co.in')?.state).toBe('failed');
    expect(JSON.stringify(await inbox())).not.toContain('secret-smtp-detail');
    mailDown = false;
    const failed = (await inbox()).find((m) => m.to === 'fourth@appam.co.in')!;
    expect((await admin.http.post(`/api/v1/admin/emails/${failed.id}/resend`)).body.data.state).toBe('sent');
    expect((await admin.http.post(`/api/v1/admin/emails/${failed.id}/resend`)).status).toBe(409);
  });

  it('never sends to demo addresses', async () => {
    const sent = delivered.length;
    const agent = w.agent();
    await agent.post('/api/v1/auth/join').send({ ...joinInput, owner: { ...joinInput.owner, email: 'someone@demo.example' } });
    await expect.poll(() => delivered.length).toBe(sent + 1);
    expect(delivered.at(-1)!.to).toBe('boss@real.co.in');
    expect((await w.database.emails.findOne({ to: 'someone@demo.example' }))!.state).toBe('kept');
  });
});

describe('the owner’s switch', () => {
  it('hides the restaurant at once, keeps existing bookings, and brings it back', async () => {
    const r = await w.restaurant();
    const dish = await w.item(r);
    const guest = await w.signUp();
    const owner = await w.signUp('restaurant', [r._id]);
    const booking = await w.booked(guest.http, r, [[dish, 1]]);
    await owner.http.patch(w.manage(r)).send({ visible: false });
    expect(await listed(r.slug)).toBe(false);
    expect((await w.agent().get('/api/v1/restaurants').query({ q: r.name })).body.data).toEqual([]);
    expect((await w.book(guest.http, w.bookingBody(r, [[dish, 1]]))).status).toBe(404);
    expect((await guest.http.get(`/api/v1/bookings/${booking.id}`)).body.data.status).toBe('requested');
    expect((await owner.http.get(w.manage(r, '/bookings'))).body.data).toHaveLength(1);
    await owner.http.patch(w.manage(r)).send({ visible: true });
    expect(await listed(r.slug)).toBe(true);
  });
  it('cannot override an admin’s suspension', async () => {
    const r = await w.restaurant();
    const owner = await w.signUp('restaurant', [r._id]);
    const admin = await w.signUp('admin');
    const url = `/api/v1/admin/restaurants/${r._id.toHexString()}`;
    await admin.http.patch(url).send({ suspended: true });
    await owner.http.patch(w.manage(r)).send({ visible: true });
    expect(await listed(r.slug)).toBe(false);
    expect((await admin.http.patch(url).send({ suspended: true })).status).toBe(409);
    await admin.http.patch(url).send({ suspended: false });
    expect(await listed(r.slug)).toBe(true);
  });
});

describe('administration', () => {
  it('gives and removes access to a restaurant', async () => {
    const r = await w.restaurant();
    const admin = await w.signUp('admin');
    const helper = await w.signUp();
    const people = `/api/v1/admin/restaurants/${r._id.toHexString()}/people`;
    expect((await admin.http.post(people).send({ email: 'missing@example.com' })).status).toBe(404);
    expect((await admin.http.post(people).send({ email: admin.email })).status).toBe(409);
    await admin.http.post(people).send({ email: helper.email });
    expect((await helper.http.get('/api/v1/manage')).body.data).toHaveLength(1);
    expect((await admin.http.delete(`${people}/${helper.id}`)).status).toBe(204);
    expect((await helper.http.get('/api/v1/manage')).status).toBe(403);
    expect((await helper.http.get('/api/v1/auth/me')).body.data.role).toBe('customer');
  });
  it('blocks an account at once, but never an admin', async () => {
    const admin = await w.signUp('admin');
    const person = await w.signUp();
    const set = (id: string, blocked: boolean) => admin.http.patch(`/api/v1/admin/accounts/${id}`).send({ blocked });
    expect((await set(person.id, true)).status).toBe(204);
    expect((await person.http.get('/api/v1/bookings')).status).toBe(401);
    const signIn = () => w.agent().post('/api/v1/auth/login').send({ email: person.email, password: PASSWORD });
    expect((await signIn()).body.error.code).toBe('BLOCKED');
    await set(person.id, false);
    expect((await signIn()).status).toBe(200);
    expect((await set(admin.id, true)).status).toBe(409);
  });
  it('sees every booking and the state of the platform', async () => {
    const admin = await w.signUp('admin');
    const overview = (await admin.http.get('/api/v1/admin/overview')).body.data;
    expect(overview.pending).toBe(await w.database.restaurants.countDocuments({ status: 'pending' }));
    expect((await admin.http.get('/api/v1/admin/bookings')).body.data.length).toBe(overview.activeBookings);
    expect(JSON.stringify((await admin.http.get('/api/v1/admin/accounts')).body)).not.toMatch(/argon|passwordHash/);
  });
});

describe('photos', () => {
  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  it('stores a real image and serves it safely', async () => {
    const r = await w.restaurant();
    const owner = await w.signUp('restaurant', [r._id]);
    const send = (type: string, body: Buffer) => owner.http.post(w.manage(r, '/photos')).set('Content-Type', type).send(body);
    const { photo } = (await send('image/png', PNG)).body.data;
    expect((await owner.http.patch(w.manage(r)).send({ photo })).body.data.photo).toBe(photo);
    const seen = await w.agent().get(photo);
    expect(seen.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff' });
    expect(seen.headers['cache-control']).toContain('immutable');
    expect((await send('image/png', Buffer.from('<script>alert(1)</script>'))).status).toBe(422);
    expect((await send('image/svg+xml', Buffer.from('<svg/>'))).status).toBe(400);
    expect((await send('image/png', Buffer.concat([PNG, Buffer.alloc(2_200_000)]))).status).toBe(413);
    const guest = await w.signUp();
    expect((await guest.http.post(w.manage(r, '/photos')).set('Content-Type', 'image/png').send(PNG)).status).toBe(403);
  });
});

describe('live updates', () => {
  it('reach the people concerned and nobody else, whichever copy of the server they use', async () => {
    // A second copy of the app on the same database, as a host may start at any time.
    const other = createApp({
      config: w.config,
      database: w.database,
      logger: pino({ level: 'silent' }),
      now: () => w.clock.now,
      limitMultiplier: 1000,
    });
    const r = await w.restaurant();
    const [guest, stranger, owner] = [await w.signUp(), await w.signUp(), await w.signUp('restaurant', [r._id])];
    const listen = async (email: string) => {
      const http = request.agent(other);
      http.set('Origin', ORIGIN);
      await http.post('/api/v1/auth/login').send({ email, password: PASSWORD });
      let cursor = (await http.get('/api/v1/live')).body.data.cursor as string;
      const heard = new Map<string, LiveEvent>();
      return async () => {
        const feed = (await http.get('/api/v1/live').query({ after: cursor })).body.data as LiveFeed;
        cursor = feed.cursor;
        for (const event of feed.events) heard.set(event.id, event);
        return [...heard.values()];
      };
    };
    const [toGuest, toStranger, toOwner] = [await listen(guest.email), await listen(stranger.email), await listen(owner.email)];
    const booking = await w.booked(guest.http, r, [[await w.item(r), 1]], { arrivalAt: istTime('14:00') });
    await owner.http.post(w.manage(r, `/bookings/${booking.id}/status`)).send({ to: 'confirmed' });
    await expect.poll(async () => (await toGuest()).at(-1)?.title).toBe(`${r.name} confirmed your table`);
    expect((await toOwner())[0]).toMatchObject({ kind: 'booking', what: 'new', title: expect.stringContaining('2 guests') });
    expect(await toStranger()).toEqual([]);
    expect((await w.agent().get('/api/v1/live')).status).toBe(401);
  });

  it('tells a page that was away too long to reload everything', async () => {
    const { http } = await w.signUp();
    const asked = (after: Date) => http.get('/api/v1/live').query({ after: after.toISOString() });
    expect((await asked(new Date(Date.now() - 60_000))).body.data.missed).toBe(false);
    expect((await asked(new Date(Date.now() - 3 * 3_600_000))).body.data.missed).toBe(true);
    expect((await http.get('/api/v1/live').query({ after: 'yesterday' })).status).toBe(422);
  });
});
