import { randomUUID } from 'node:crypto';
import type { Booking, JoinInput } from '@pof/shared';
import { ObjectId } from 'mongodb';
import { pino } from 'pino';
import request from 'supertest';
import { inject } from 'vitest';
import type { Config } from '../src/config.ts';
import type { MenuItemDoc, RestaurantDoc, UserDoc } from '../src/db/collections.ts';
import { connectDatabase } from '../src/db/connection.ts';
import { ensureSchema } from '../src/db/schema.ts';
import { createApp, type AppOptions } from '../src/http/app.ts';

export const ORIGIN = 'http://localhost:5173';
/** Tuesday 10 March 2026, 12:00 in India. */
export const NOON = new Date('2026-03-10T06:30:00Z');
export const istTime = (time: string, date = '2026-03-10') => new Date(`${date}T${time}:00+05:30`).toISOString();
export const PASSWORD = 'correct horse battery';

export async function createWorld(options: Partial<AppOptions> = {}) {
  const config: Config = {
    NODE_ENV: 'test',
    PORT: 0,
    LOG_LEVEL: 'silent',
    APP_ORIGINS: [ORIGIN],
    TRUST_PROXY_HOPS: 0,
    MONGODB_URI: inject('mongoUri'),
    MONGODB_DB: `t_${randomUUID().slice(0, 8)}`,
    PUBLIC_URL: 'http://localhost:4000',
    SMTP_URL: '',
    MAIL_FROM: '',
    ADMIN_EMAIL: 'boss@real.co.in',
  };
  const database = await connectDatabase(config);
  await ensureSchema(database);
  const clock = { now: NOON };
  const app = createApp({ config, database, logger: pino({ level: 'silent' }), now: () => clock.now, limitMultiplier: 1000, ...options });

  const agent = () => {
    const jar = request.agent(app);
    jar.set('Origin', ORIGIN);
    return jar;
  };
  let serial = 0;
  async function signUp(role: UserDoc['role'] = 'customer', restaurantIds: ObjectId[] = []) {
    serial += 1;
    const http = agent();
    const email = `person${serial}@example.com`;
    const res = await http.post('/api/v1/auth/register').send({ name: `Person ${serial}`, email, phone: '9876543210', password: PASSWORD });
    if (res.status !== 201) throw new Error(`Sign-up failed: ${res.text}`);
    if (role !== 'customer') await database.users.updateOne({ email }, { $set: { role, restaurantIds } });
    return { http, email, id: res.body.data.id as string };
  }
  async function restaurant(overrides: Partial<RestaurantDoc> = {}) {
    serial += 1;
    const doc: RestaurantDoc = {
      _id: new ObjectId(),
      slug: `place-${serial}`,
      name: `Place ${serial}`,
      cuisine: 'Test',
      area: 'Town',
      address: '1 Test Road',
      phone: '+919876500000',
      description: '',
      taxRateBps: 500,
      photo: '',
      licence: '',
      status: 'approved',
      reviewNote: '',
      visible: true,
      holidays: [],
      hours: Array.from({ length: 7 }, () => ({ open: 660, close: 1320 })),
      prepMinutes: 30,
      daysAhead: 2,
      seats: 12,
      isSample: false,
      createdAt: NOON,
      updatedAt: NOON,
      ...overrides,
    };
    await database.restaurants.insertOne(doc);
    return doc;
  }
  async function item(place: RestaurantDoc, overrides: Partial<MenuItemDoc> = {}) {
    serial += 1;
    const doc: MenuItemDoc = {
      _id: new ObjectId(),
      restaurantId: place._id,
      name: `Dish ${serial}`,
      description: '',
      section: 'Mains',
      price: 10_000,
      diet: 'veg',
      photo: '',
      available: true,
      stock: null,
      archived: false,
      isSample: false,
      createdAt: NOON,
      updatedAt: NOON,
      ...overrides,
    };
    await database.menuItems.insertOne(doc);
    return doc;
  }
  const bookingBody = (r: RestaurantDoc, lines: [MenuItemDoc, number][], extra: object = {}) => {
    const subtotal = lines.reduce((sum, [i, q]) => sum + i.price * q, 0);
    return {
      restaurantId: r._id.toHexString(),
      party: 2,
      lines: lines.map(([i, quantity]) => ({ itemId: i._id.toHexString(), quantity })),
      arrivalAt: istTime('13:00'),
      note: '',
      expectedTotal: subtotal + Math.round((subtotal * r.taxRateBps) / 10_000),
      ...extra,
    };
  };
  const book = (http: ReturnType<typeof agent>, body: object, key: string = randomUUID()) =>
    http.post('/api/v1/bookings').set('Idempotency-Key', key).send(body);
  async function booked(http: ReturnType<typeof agent>, r: RestaurantDoc, lines: [MenuItemDoc, number][], extra: object = {}): Promise<Booking> {
    const res = await book(http, bookingBody(r, lines, extra));
    if (res.status !== 201) throw new Error(`Booking failed: ${res.text}`);
    return res.body.data;
  }
  const manage = (r: RestaurantDoc, path = '') => `/api/v1/manage/${r._id.toHexString()}${path}`;
  const close = async () => {
    await database.db.dropDatabase();
    await database.client.close();
  };
  return { app, config, database, clock, agent, signUp, restaurant, item, bookingBody, book, booked, manage, close };
}
export type World = Awaited<ReturnType<typeof createWorld>>;

export const joinInput: JoinInput = {
  owner: { name: 'Lakshmi Menon', email: 'lakshmi@appam.co.in', phone: '9876543210', password: PASSWORD },
  restaurant: {
    name: 'The Appam Table',
    cuisine: 'Kerala',
    area: 'HSR Layout',
    address: '19, 27th Main Road',
    phone: '9845000107',
    description: 'Appams and stew',
    licence: '',
    photo: '',
    seats: 30,
  },
};
