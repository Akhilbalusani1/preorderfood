import { readFileSync } from 'node:fs';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, vercelDefaults } from '../src/config.ts';
import { ensureSchema } from '../src/db/schema.ts';
import { createApp, type AppOptions } from '../src/http/app.ts';
import { createWorld, joinInput, ORIGIN, type World } from './helpers.ts';

/** What changes when a host runs several copies of the server and pauses them between requests. */
let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());
const copy = (options: Partial<AppOptions> = {}) =>
  createApp({ config: w.config, database: w.database, logger: pino({ level: 'silent' }), ...options });

describe('several copies of the server', () => {
  it('count failed sign-ins together, without storing the email', async () => {
    const copies = [copy(), copy(), copy()];
    const { email } = await w.signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      const res = await request(copies[i % 3]!)
        .post('/api/v1/auth/login')
        .set('Origin', ORIGIN)
        .send({ email, password: 'wrong' });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([...Array(8).fill(401), 429, 429]);
    expect(JSON.stringify(await w.database.rateLimits.find().toArray())).not.toContain(email);
  });
  it('count simultaneous attempts exactly', async () => {
    const copies = [copy(), copy()];
    const { email } = await w.signUp();
    const all = await Promise.all(
      Array.from({ length: 14 }, (_, i) =>
        request(copies[i % 2]!)
          .post('/api/v1/auth/login')
          .set('Origin', ORIGIN)
          .send({ email, password: 'wrong' }),
      ),
    );
    expect(all.filter((r) => r.status === 401)).toHaveLength(8);
    expect(all.filter((r) => r.status === 429)).toHaveLength(6);
  });
  it('do not count successful sign-ins, and start again when the time is up', async () => {
    const app = copy();
    const { email } = await w.signUp();
    const signIn = (password: string) => request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email, password });
    for (let i = 0; i < 9; i += 1) expect((await signIn('correct horse battery')).status).toBe(200);
    for (let i = 0; i < 9; i += 1) await signIn('wrong');
    expect((await signIn('wrong')).status).toBe(429);
    await w.database.rateLimits.updateMany({}, { $set: { resetAt: new Date(Date.now() - 1000) } });
    expect((await signIn('wrong')).status).toBe(401);
  });
  it('can prepare an empty database at the same moment', async () => {
    const fresh = await createWorld();
    await fresh.database.db.dropDatabase();
    await Promise.all([1, 2, 3].map(() => ensureSchema(fresh.database)));
    await expect(fresh.database.users.insertOne({ name: 'No shape' } as never)).rejects.toMatchObject({ code: 121 });
    expect(await fresh.database.users.indexExists('email_1')).toBe(true);
    await fresh.close();
  });
});

describe('a host that pauses the server after each answer', () => {
  it('is told about emails and updates that are still on their way', async () => {
    const pending: Promise<unknown>[] = [];
    let sent = 0;
    const app = copy({
      background: (work) => void pending.push(work),
      limitMultiplier: 1000,
      deliver: async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        sent += 1;
      },
    });
    const res = await request(app).post('/api/v1/auth/join').set('Origin', ORIGIN).send(joinInput);
    expect(res.status).toBe(201);
    expect(sent).toBe(0);
    await Promise.all(pending);
    expect(sent).toBe(2);
    expect(await w.database.emails.countDocuments({ state: 'sent' })).toBe(2);
    expect(await w.database.liveEvents.countDocuments({ admins: true })).toBe(1);
  });
  it('shows an email whose delivery was cut off as not delivered', async () => {
    const admin = await w.signUp('admin');
    await w.database.emails.updateMany({}, { $set: { state: 'sending', at: new Date(Date.now() - 11 * 60_000) } });
    const { data } = (await admin.http.get('/api/v1/admin/emails')).body;
    expect(data.length).toBeGreaterThan(0);
    expect(data.every((e: { state: string }) => e.state === 'failed')).toBe(true);
  });
});

describe('Vercel', () => {
  it('knows its own addresses, and accepts only https', () => {
    const env = {
      VERCEL_PROJECT_PRODUCTION_URL: 'pof.example.app',
      VERCEL_URL: 'pof-abc.example.app',
      MONGODB_URI: 'mongodb://x',
      MONGODB_DB: 'pof',
    };
    expect(loadConfig({ ...vercelDefaults(env), ...env })).toMatchObject({
      NODE_ENV: 'production',
      TRUST_PROXY_HOPS: 1,
      APP_ORIGINS: ['https://pof.example.app', 'https://pof-abc.example.app'],
    });
  });
  it('sends the same security headers with its pages as the server does', async () => {
    const app = copy({ config: { ...w.config, NODE_ENV: 'production' } });
    const { headers } = await request(app).get('/api/health/live');
    const file = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const pages = Object.fromEntries(file.headers.find((h) => h.source === '/(.*)')!.headers.map((h) => [h.key.toLowerCase(), h.value]));
    const security = Object.entries(headers as Record<string, string>).filter(([key]) =>
      /^(content-sec|cross-|strict-|referrer|x-|origin-)/.test(key),
    );
    expect(pages).toEqual(Object.fromEntries(security));
  });
});
