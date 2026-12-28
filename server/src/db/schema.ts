import { ORDER_STATUSES } from '@pof/shared';
import type { Document, IndexDescription } from 'mongodb';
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
      role: { enum: ['customer', 'staff', 'admin'] },
      restaurantIds: { bsonType: 'array', items: id },
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [{ key: { email: 1 }, unique: true }, { key: { restaurantIds: 1 } }],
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
      taxRateBps: int,
      active: bool,
      acceptingOrders: bool,
      hours: { bsonType: 'array', minItems: 7, maxItems: 7, items: { oneOf: [{ bsonType: 'null' }, object({ open: int, close: int })] } },
      leadMinutes: int,
      daysAhead: int,
      slotCapacity: int,
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [{ key: { slug: 1 }, unique: true }, { key: { active: 1, name: 1 } }],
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
      available: bool,
      stock: { oneOf: [{ bsonType: 'null' }, int] },
      archived: bool,
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [{ key: { restaurantId: 1, archived: 1, section: 1, name: 1 } }],
  },
  pickup_slots: {
    validator: object({ _id: str, restaurantId: id, startsAt: date, booked: int }),
    indexes: [{ key: { startsAt: 1 }, expireAfterSeconds: 7 * 24 * 3600 }],
  },
  orders: {
    validator: object({
      _id: id,
      number: str,
      customerId: id,
      customer: object({ name: str, phone: str }),
      restaurantId: id,
      restaurant: object({ slug: str, name: str, address: str, phone: str }),
      lines: {
        bsonType: 'array',
        minItems: 1,
        items: object({ itemId: id, name: str, unitPrice: int, quantity: { ...int, minimum: 1 }, lineTotal: int, stockTaken: bool }),
      },
      bill: billSchema,
      depositStatus: { enum: ['simulated_paid', 'simulated_returned', 'simulated_kept'] },
      depositReference: str,
      pickupAt: date,
      note: str,
      status: { enum: [...ORDER_STATUSES] },
      history: {
        bsonType: 'array',
        minItems: 1,
        items: object({ status: { enum: [...ORDER_STATUSES] }, at: date, by: { enum: ['customer', 'kitchen'] }, reason: str }, ['reason']),
      },
      idempotencyKey: str,
      requestHash: str,
      isSample: bool,
      createdAt: date,
      updatedAt: date,
    }),
    indexes: [
      { key: { number: 1 }, unique: true },
      { key: { customerId: 1, idempotencyKey: 1 }, unique: true },
      { key: { customerId: 1, createdAt: -1 } },
      { key: { restaurantId: 1, pickupAt: -1 } },
      { key: { restaurantId: 1, status: 1, pickupAt: 1 } },
    ],
  },
  audit_events: {
    validator: object({ _id: id, at: date, actorId: id, actor: str, restaurantId: { oneOf: [{ bsonType: 'null' }, id] }, action: str, detail: str }),
    indexes: [{ key: { at: -1 } }],
  },
};

/** Creates missing collections and indexes and refreshes validators. Safe to run on every start. */
export async function ensureSchema({ db }: Database): Promise<void> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  await Promise.all(
    Object.entries(schemas).map(async ([name, { validator, indexes }]) => {
      const options = { validator: { $jsonSchema: validator }, validationLevel: 'strict', validationAction: 'error' } as const;
      if (existing.has(name)) await db.command({ collMod: name, ...options });
      else await db.createCollection(name, options);
      await db.collection(name).createIndexes(indexes);
    }),
  );
}
