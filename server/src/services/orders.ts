import { createHash, randomInt } from 'node:crypto';
import {
  ACTIVE_STATUSES,
  calculateBill,
  canStaffMove,
  customerCanCancel,
  depositFor,
  type Order,
  type OrderStatus,
  type PageMeta,
  type PlaceOrderInput,
  type Quote,
  type QuoteInput,
  type StaffOrder,
  type StatusChangeInput,
} from '@pof/shared';
import type { ClientSession, Filter } from 'mongodb';
import { MongoServerError, ObjectId } from 'mongodb';
import type { Database, OrderDoc, OrderLineDoc, RestaurantDoc, UserDoc } from '../db/collections.ts';
import { inTransaction } from '../db/transaction.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import type { DepositGateway } from '../payments/deposit.ts';
import { recordActivity } from './audit.ts';
import { slotKey } from './browse.ts';
import { isOffered } from './slots.ts';

const PAGE_SIZE = 20;
// No 0/O, 1/I/L: numbers are read aloud at a counter.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const createNumber = () => {
  const chars = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${chars.slice(0, 3)}-${chars.slice(3)}`;
};
const duplicateOf = (error: unknown, field: string) =>
  error instanceof MongoServerError && error.code === 11000 && field in ((error.keyPattern as object | undefined) ?? {});

const toBase = (o: OrderDoc) => ({
  id: o._id.toHexString(),
  number: o.number,
  status: o.status,
  pickupAt: o.pickupAt.toISOString(),
  createdAt: o.createdAt.toISOString(),
  note: o.note,
  restaurant: { id: o.restaurantId.toHexString(), ...o.restaurant },
  lines: o.lines.map((l) => ({ itemId: l.itemId.toHexString(), name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.lineTotal })),
  bill: o.bill,
  depositStatus: o.depositStatus,
  history: o.history.map((h) => ({ ...h, at: h.at.toISOString() })),
});
const toOrder = (o: OrderDoc, now: Date): Order => ({ ...toBase(o), canCancel: customerCanCancel(o.status, o.pickupAt, now) });
const toStaffOrder = (o: OrderDoc): StaffOrder => ({ ...toBase(o), customer: o.customer });

function requestHash(input: PlaceOrderInput) {
  const lines = [...input.lines].sort((a, b) => a.itemId.localeCompare(b.itemId)).map((l) => [l.itemId, l.quantity]);
  const at = new Date(input.pickupAt).toISOString();
  return createHash('sha256')
    .update(JSON.stringify([input.restaurantId, lines, at, input.note]))
    .digest('hex');
}

export function createOrderService(database: Database, deposits: DepositGateway) {
  const { client, orders, restaurants, menuItems, slots } = database;

  async function openRestaurant(id: string, session?: ClientSession): Promise<RestaurantDoc> {
    const doc = await restaurants.findOne({ _id: new ObjectId(id), active: true }, { session });
    if (!doc) throw notFound('That kitchen');
    if (!doc.acceptingOrders) throw conflict('KITCHEN_CLOSED', `${doc.name} has paused new orders.`);
    return doc;
  }

  async function replay(customerId: ObjectId, idempotencyKey: string, hash: string) {
    const existing = await orders.findOne({ customerId, idempotencyKey });
    if (existing && existing.requestHash !== hash) {
      throw conflict('KEY_REUSED', 'This checkout was already used for a different order. Start again from your ticket.');
    }
    return existing;
  }

  /** Conditional update: succeeds only if the item can still be sold in this quantity. */
  async function takeItem(restaurantId: ObjectId, line: { itemId: string; quantity: number }, session: ClientSession): Promise<OrderLineDoc> {
    const _id = new ObjectId(line.itemId);
    const item = await menuItems.findOneAndUpdate(
      { _id, restaurantId, archived: false, available: true, $or: [{ stock: null }, { stock: { $gte: line.quantity } }] },
      [{ $set: { stock: { $cond: [{ $eq: ['$stock', null] }, null, { $subtract: ['$stock', line.quantity] }] } } }],
      { session, returnDocument: 'after' },
    );
    if (!item) {
      const current = await menuItems.findOne({ _id, restaurantId }, { session });
      const short = current && !current.archived && current.available && current.stock;
      throw conflict(
        'ITEM_UNAVAILABLE',
        short ? `Only ${current.stock} of ${current.name} left.` : `${current?.name ?? 'An item'} is no longer available.`,
      );
    }
    return {
      itemId: _id,
      name: item.name,
      unitPrice: item.price,
      quantity: line.quantity,
      lineTotal: item.price * line.quantity,
      stockTaken: item.stock !== null,
    };
  }

  /** Moves an order only if nobody else has moved it first, and undoes its reservations when it is called off. */
  async function move(order: OrderDoc, to: OrderStatus, by: 'customer' | 'kitchen', reason: string, actor: UserDoc): Promise<OrderDoc> {
    const calledOff = to === 'cancelled' || to === 'declined';
    const at = new Date();
    const moved = await inTransaction(client, async (session) => {
      const updated = await orders.findOneAndUpdate(
        { _id: order._id, status: order.status },
        {
          $set: {
            status: to,
            updatedAt: at,
            ...(calledOff ? { depositStatus: 'simulated_returned' as const } : to === 'no_show' ? { depositStatus: 'simulated_kept' as const } : {}),
          },
          $push: { history: { status: to, at, by, ...(reason ? { reason } : {}) } },
        },
        { session, returnDocument: 'after' },
      );
      if (!updated) throw conflict('INVALID_TRANSITION', 'This order has just been updated. Check its latest status.');
      if (calledOff) {
        await slots.updateOne({ _id: slotKey(order.restaurantId, order.pickupAt), booked: { $gt: 0 } }, { $inc: { booked: -1 } }, { session });
        for (const line of order.lines.filter((l) => l.stockTaken)) {
          await menuItems.updateOne({ _id: line.itemId, stock: { $ne: null } }, { $inc: { stock: line.quantity } }, { session });
        }
      }
      if (by === 'kitchen') {
        await recordActivity(
          database,
          { actor, restaurantId: order.restaurantId, action: 'order.status', detail: `${order.number}: ${order.status} → ${to}` },
          session,
        );
      }
      return updated;
    });
    if (calledOff) await deposits.giveBack({ reference: order.depositReference, amount: order.bill.deposit });
    return moved;
  }

  async function page(filter: Filter<OrderDoc>, sort: Record<string, 1 | -1>, pageNumber: number) {
    const [docs, total] = await Promise.all([
      orders
        .find(filter)
        .sort({ ...sort, _id: 1 })
        .skip((pageNumber - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .toArray(),
      orders.countDocuments(filter),
    ]);
    const meta: PageMeta = { page: pageNumber, pageSize: PAGE_SIZE, total };
    return { docs, meta };
  }
  const statusFilter = (view: 'active' | 'past') => (view === 'active' ? { $in: [...ACTIVE_STATUSES] } : { $nin: [...ACTIVE_STATUSES] });

  return {
    async quote(input: QuoteInput): Promise<Quote> {
      const restaurant = await openRestaurant(input.restaurantId);
      const items = await menuItems
        .find({ restaurantId: restaurant._id, _id: { $in: input.lines.map((l) => new ObjectId(l.itemId)) }, archived: false })
        .toArray();
      const byId = new Map(items.map((item) => [item._id.toHexString(), item]));
      const lines = input.lines.map((line) => {
        const item = byId.get(line.itemId);
        if (!item?.available || item.stock === 0) throw conflict('ITEM_UNAVAILABLE', `${item?.name ?? 'An item'} is no longer available.`);
        if (item.stock !== null && item.stock < line.quantity) throw conflict('ITEM_UNAVAILABLE', `Only ${item.stock} of ${item.name} left.`);
        return { itemId: line.itemId, name: item.name, unitPrice: item.price, quantity: line.quantity, lineTotal: item.price * line.quantity };
      });
      return { lines, bill: calculateBill(lines, restaurant.taxRateBps) };
    },

    async place(customer: UserDoc, input: PlaceOrderInput, idempotencyKey: string, now: Date): Promise<{ order: Order; created: boolean }> {
      if (customer.role !== 'customer')
        throw new AppError(403, 'FORBIDDEN', 'Kitchen and admin accounts cannot place orders. Use a customer account.');
      const hash = requestHash(input);
      const earlier = await replay(customer._id, idempotencyKey, hash);
      if (earlier) return { order: toOrder(earlier, now), created: false };

      const pickupAt = new Date(input.pickupAt);
      const requireOffered = (restaurant: RestaurantDoc) => {
        if (!isOffered(restaurant, pickupAt, now)) throw conflict('SLOT_UNAVAILABLE', 'That pickup time is no longer offered. Choose another.');
      };
      const current = await openRestaurant(input.restaurantId);
      requireOffered(current);
      const restaurantId = current._id;
      const slotId = slotKey(restaurantId, pickupAt);
      const number = createNumber();

      // Created outside the transaction so that, inside it, a missed update can only mean "full".
      await slots
        .updateOne({ _id: slotId }, { $setOnInsert: { restaurantId, startsAt: pickupAt, booked: 0 } }, { upsert: true })
        .catch((error: unknown) => {
          if (!duplicateOf(error, '_id')) throw error;
        });

      // The transaction refuses the order unless its total equals expectedTotal, so this amount is safe to use.
      const amount = depositFor(input.expectedTotal);
      const { reference } = await deposits.collect({ orderNumber: number, amount });
      try {
        const order = await inTransaction(client, async (session) => {
          const restaurant = await openRestaurant(input.restaurantId, session);
          requireOffered(restaurant);
          const lines: OrderLineDoc[] = [];
          for (const line of input.lines) lines.push(await takeItem(restaurantId, line, session));
          const bill = calculateBill(lines, restaurant.taxRateBps);
          if (bill.total !== input.expectedTotal) throw conflict('PRICE_CHANGED', 'A price has changed. Check the new total before you order.');

          const slot = await slots.updateOne({ _id: slotId, booked: { $lt: restaurant.slotCapacity } }, { $inc: { booked: 1 } }, { session });
          if (slot.matchedCount === 0) throw conflict('SLOT_UNAVAILABLE', 'That pickup time has just filled up. Choose another.');

          const doc: OrderDoc = {
            _id: new ObjectId(),
            number,
            customerId: customer._id,
            customer: { name: customer.name, phone: customer.phone },
            restaurantId,
            restaurant: { slug: restaurant.slug, name: restaurant.name, address: restaurant.address, phone: restaurant.phone },
            lines,
            bill,
            depositStatus: 'simulated_paid',
            depositReference: reference,
            pickupAt,
            note: input.note,
            status: 'placed',
            history: [{ status: 'placed', at: now, by: 'customer' }],
            idempotencyKey,
            requestHash: hash,
            isSample: false,
            createdAt: now,
            updatedAt: now,
          };
          await orders.insertOne(doc, { session });
          return doc;
        });
        return { order: toOrder(order, now), created: true };
      } catch (error) {
        await deposits.giveBack({ reference, amount });
        // A twin request may have won the race and used the last place or portion for this very order.
        const twin = await replay(customer._id, idempotencyKey, hash);
        if (twin) return { order: toOrder(twin, now), created: false };
        throw error;
      }
    },

    async listMine(user: UserDoc, query: { view: 'active' | 'past'; page: number }, now: Date) {
      const { docs, meta } = await page({ customerId: user._id, status: statusFilter(query.view) }, { createdAt: -1 }, query.page);
      return { data: docs.map((doc) => toOrder(doc, now)), meta };
    },

    async getMine(user: UserDoc, id: string, now: Date) {
      const doc = await orders.findOne({ _id: new ObjectId(id), customerId: user._id });
      if (!doc) throw notFound('That order');
      return toOrder(doc, now);
    },

    async cancelMine(user: UserDoc, id: string, now: Date) {
      const doc = await orders.findOne({ _id: new ObjectId(id), customerId: user._id });
      if (!doc) throw notFound('That order');
      if (!customerCanCancel(doc.status, doc.pickupAt, now)) {
        throw conflict('CANCEL_CLOSED', `This order can no longer be cancelled here. Call ${doc.restaurant.name} on ${doc.restaurant.phone}.`);
      }
      return toOrder(await move(doc, 'cancelled', 'customer', '', user), now);
    },

    async listForKitchen(restaurantId: ObjectId, query: { view: 'active' | 'past'; page: number }) {
      const { docs, meta } = await page(
        { restaurantId, status: statusFilter(query.view) },
        { pickupAt: query.view === 'active' ? 1 : -1 },
        query.page,
      );
      return { data: docs.map(toStaffOrder), meta };
    },

    async changeStatus(staff: UserDoc, restaurantId: ObjectId, id: string, input: StatusChangeInput, now: Date) {
      const doc = await orders.findOne({ _id: new ObjectId(id), restaurantId });
      if (!doc) throw notFound('That order');
      if (!canStaffMove(doc.status, input.to)) throw conflict('INVALID_TRANSITION', `An order that is ${doc.status} cannot become ${input.to}.`);
      if (input.to === 'no_show' && now < doc.pickupAt) throw conflict('INVALID_TRANSITION', 'Wait until the pickup time before marking a no-show.');
      return toStaffOrder(await move(doc, input.to, 'kitchen', input.reason, staff));
    },
  };
}
