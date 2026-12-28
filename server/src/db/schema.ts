import { BOOKING_STATUSES, RESTAURANT_STATUSES } from '@pof/shared';
import { createHash } from 'node:crypto';
import type { Document, IndexDescription } from 'mongodb';
import { KEEP_EVENTS_SECONDS } from '../services/live.ts';
import type { Database } from './collections.ts';

const str = { bsonType: 'string' };
const int = { bsonType: ['int', 'long', 'double'], minimum: 0, multipleOf: 1 };
const bool = { bsonType: 'bool' };
const date = { bsonType: 'date' };
const id = { bsonType: 'objectId' };
const object = (properties: Record<string, Document>, optional: string[] = []): Document => ({
  bsonType: 'object',
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
  properties,
  additionalProperties: false,
});

const billSchema = object({ subtotal: int, taxRateBps: int, tax: int, total: int, deposit: int, balance: int });

/** Last line of defence behind request validation: the stored shape and enums of every collection. */
const schemas: Record<string, { validator: Document; indexes: IndexDescription[] }> = {
  users: {
    validator: object({
      _id: id,
      name: str,
      email: str,
      phone: str,
      passwordHash: str,
      role: { enum: ['customer', 'restaurant', 'admin'] },
      restaurantIds: { bsonType: 'array', items: id },
      blocked: bool,
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [{ key: { email: 1 }, unique: true }, { key: { restaurantIds: 1 } }, { key: { createdAt: -1 } }],
  },
  sessions: {
    validator: object({ _id: str, userId: id, createdAt: date, expiresAt: date }),
    indexes: [{ key: { userId: 1 } }, { key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  },
  restaurants: {
    validator: object({
      _id: id,
      slug: str,
      name: str,
      cuisine: str,
      area: str,
      address: str,
      phone: str,
      description: str,
      photo: str,
      licence: str,
      taxRateBps: int,
      status: { enum: [...RESTAURANT_STATUSES] },
      reviewNote: str,
      visible: bool,
      hours: { bsonType: 'array', minItems: 7, maxItems: 7, items: { oneOf: [{ bsonType: 'null' }, object({ open: int, close: int })] } },
      holidays: { bsonType: 'array', items: object({ date: str, reason: str }) },
      prepMinutes: int,
      daysAhead: int,
      seats: { ...int, minimum: 1 },
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [{ key: { slug: 1 }, unique: true }, { key: { status: 1, visible: 1, name: 1 } }],
  },
  menu_items: {
    validator: object({
      _id: id,
      restaurantId: id,
      name: str,
      description: str,
      section: str,
      price: { ...int, minimum: 1 },
      diet: { enum: ['veg', 'egg', 'nonveg'] },
      photo: str,
      available: bool,
      stock: { oneOf: [{ bsonType: 'null' }, int] },
      archived: bool,
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [{ key: { restaurantId: 1, archived: 1, section: 1, name: 1 } }],
  },
  seat_blocks: {
    validator: object({ _id: str, restaurantId: id, startsAt: date, taken: int }),
    indexes: [{ key: { startsAt: 1 }, expireAfterSeconds: 7 * 24 * 3600 }],
  },
  bookings: {
    validator: object({
      _id: id,
      number: str,
      guestId: id,
      guest: object({ name: str, phone: str }),
      restaurantId: id,
      restaurant: object({ slug: str, name: str, address: str, phone: str, photo: str }),
      party: { ...int, minimum: 1 },
      arrivalAt: date,
      prepMinutes: int,
      requestedArrivalAt: { oneOf: [{ bsonType: 'null' }, date] },
      lines: {
        bsonType: 'array',
        minItems: 1,
        items: object({ itemId: id, name: str, unitPrice: int, quantity: { ...int, minimum: 1 }, lineTotal: int, stockTaken: bool }),
      },
      bill: billSchema,
      depositStatus: { enum: ['simulated_paid', 'simulated_returned', 'simulated_kept'] },
      depositReference: str,
      note: str,
      status: { enum: [...BOOKING_STATUSES] },
      history: {
        bsonType: 'array',
        minItems: 1,
        items: object({ status: { enum: [...BOOKING_STATUSES] }, at: date, by: { enum: ['guest', 'restaurant'] }, reason: str }, ['reason']),
      },
      unread: object({ guest: int, restaurant: int }),
      idempotencyKey: str,
      requestHash: str,
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [
      { key: { number: 1 }, unique: true },
      { key: { guestId: 1, idempotencyKey: 1 }, unique: true },
      { key: { guestId: 1, arrivalAt: -1 } },
      { key: { restaurantId: 1, arrivalAt: -1 } },
      { key: { restaurantId: 1, status: 1, arrivalAt: 1 } },
      { key: { arrivalAt: -1 } },
    ],
  },
  messages: {
    validator: object({ _id: id, bookingId: id, at: date, from: { enum: ['guest', 'restaurant', 'system'] }, author: str, text: str }),
    indexes: [{ key: { bookingId: 1, at: 1 } }],
  },
  photos: {
    validator: object({
      _id: id,
      restaurantId: id,
      type: { enum: ['image/jpeg', 'image/png', 'image/webp'] },
      data: { bsonType: 'binData' },
      createdAt: date,
    }),
    indexes: [{ key: { restaurantId: 1 } }],
  },
  emails: {
    validator: object({ _id: id, at: date, to: str, subject: str, body: str, state: { enum: ['sent', 'kept', 'failed', 'sending'] } }),
    indexes: [{ key: { at: -1 } }],
  },
  audit_events: {
    validator: object({ _id: id, at: date, actorId: id, actor: str, restaurantId: { oneOf: [{ bsonType: 'null' }, id] }, action: str, detail: str }),
    indexes: [{ key: { at: -1 } }],
  },
  live_events: {
    validator: object({
      _id: id,
      at: date,
      user: { oneOf: [{ bsonType: 'null' }, id] },
      restaurant: { oneOf: [{ bsonType: 'null' }, id] },
      admins: bool,
      event: { bsonType: 'object' },
    }),
    indexes: [{ key: { at: 1 }, expireAfterSeconds: KEEP_EVENTS_SECONDS }],
  },
  rate_limits: {
    validator: object({ _id: str, hits: int, resetAt: date }),
    indexes: [{ key: { resetAt: 1 }, expireAfterSeconds: 0 }],
  },
};
const fingerprint = createHash('sha256').update(JSON.stringify(schemas)).digest('hex');

/**
 * Creates missing collections and indexes and refreshes validators. Safe to run on every start, also by several
 * copies at once. Does nothing when the database already has this version, because some hosts start very often.
 */
export async function ensureSchema({ db }: Database): Promise<void> {
  const versions = db.collection<{ _id: string; fingerprint: string }>('schema_versions');
  if ((await versions.findOne({ _id: 'current' }))?.fingerprint === fingerprint) return;
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  await Promise.all(
    Object.entries(schemas).map(async ([name, { validator, indexes }]) => {
      const options = { validator: { $jsonSchema: validator }, validationLevel: 'strict', validationAction: 'error' } as const;
      const created =
        !existing.has(name) &&
        (await db.createCollection(name, options).then(
          () => true,
          (error: { code?: number }) => {
            if (error.code === 48) return false; // Another copy has just created it.
            throw error;
          },
        ));
      if (!created) await db.command({ collMod: name, ...options });
      await db.collection(name).createIndexes(indexes);
    }),
  );
  await versions.updateOne({ _id: 'current' }, { $set: { fingerprint } }, { upsert: true });
}
