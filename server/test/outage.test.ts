import { MongoClient, MongoNetworkError } from 'mongodb';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { collectionsOf } from '../src/db/connection.ts';
import { ensureSchema } from '../src/db/schema.ts';
import { createApp } from '../src/http/app.ts';
import { createWorld, ORIGIN, type World } from './helpers.ts';

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

describe('database trouble', () => {
  it('reports ready when connected', async () => {
    expect((await request(w.app).get('/api/health/ready')).body).toEqual({ status: 'ok' });
  });

  it('regression: health and API admit an unreachable database without leaking details', async () => {
    const client = new MongoClient('mongodb://127.0.0.1:9/', { serverSelectionTimeoutMS: 300 });
    const app = createApp({
      config: {
        NODE_ENV: 'test',
        PORT: 0,
        LOG_LEVEL: 'silent',
        APP_ORIGINS: [ORIGIN],
        TRUST_PROXY_HOPS: 0,
        MONGODB_URI: 'mongodb://x',
        MONGODB_DB: 'x',
        PUBLIC_URL: '',
        SMTP_URL: '',
        MAIL_FROM: '',
        ADMIN_EMAIL: '',
      },
      database: collectionsOf(client, 'x'),
      logger: pino({ level: 'silent' }),
    });
    expect((await request(app).get('/api/health/live')).status).toBe(200);
    expect((await request(app).get('/api/health/ready')).status).toBe(503);
    const res = await request(app).get('/api/v1/restaurants');
    expect([res.status, res.body.error.code]).toEqual([503, 'UNAVAILABLE']);
    expect(res.text).not.toMatch(/127\.0\.0\.1|ECONNREFUSED|stack/);
    await client.close();
  });

  it('hides unexpected errors', async () => {
    const broken = createApp({
      config: {
        NODE_ENV: 'test',
        PORT: 0,
        LOG_LEVEL: 'silent',
        APP_ORIGINS: [ORIGIN],
        TRUST_PROXY_HOPS: 0,
        MONGODB_URI: 'mongodb://x',
        MONGODB_DB: 'x',
        PUBLIC_URL: '',
        SMTP_URL: '',
        MAIL_FROM: '',
        ADMIN_EMAIL: '',
      },
      database: w.database,
      logger: pino({ level: 'silent' }),
      now: () => {
        throw new Error('secret detail');
      },
    });
    const res = await request(broken).get('/api/v1/restaurants');
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('secret detail');
    expect(res.body.error.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rolls everything back when the deposit step fails', async () => {
    const failing = await createWorld({
      deposits: {
        collect: async () => {
          throw new MongoNetworkError('down');
        },
        giveBack: async () => {},
      },
    });
    const r = await failing.restaurant();
    const dish = await failing.item(r, { stock: 2 });
    const { http } = await failing.signUp();
    expect((await failing.book(http, failing.bookingBody(r, [[dish, 1]]))).status).toBe(503);
    expect((await failing.database.menuItems.findOne({ _id: dish._id }))!.stock).toBe(2);
    expect(await failing.database.bookings.countDocuments()).toBe(0);
    await failing.close();
  });
});

describe('stored data', () => {
  it('is protected by validators and unique indexes, and setup can run again', async () => {
    await ensureSchema(w.database);
    const r = await w.restaurant();
    const dish = await w.item(r);
    await expect(w.database.menuItems.updateOne({ _id: dish._id }, { $set: { price: -5 } })).rejects.toThrow(/validation/i);
    await expect(w.database.menuItems.updateOne({ _id: dish._id }, { $set: { surprise: 1 } as never })).rejects.toThrow(/validation/i);
    await expect(w.restaurant({ slug: r.slug })).rejects.toThrow(/duplicate/i);
  });
  it('answers the busiest queries from indexes', async () => {
    const r = await w.restaurant();
    const plans = await Promise.all([
      w.database.bookings
        .find({ restaurantId: r._id, status: { $in: ['requested'] } })
        .sort({ arrivalAt: 1 })
        .explain(),
      w.database.bookings.find({ guestId: r._id }).sort({ arrivalAt: -1 }).explain(),
      w.database.menuItems.find({ restaurantId: r._id, archived: false }).explain(),
    ]);
    for (const plan of plans) expect(JSON.stringify(plan.queryPlanner.winningPlan)).toMatch(/IXSCAN/);
  });
  it('uses the shared test server', () => {
    expect(inject('mongoUri')).toContain('mongodb://');
  });
});
