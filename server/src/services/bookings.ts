import { createHash, randomInt } from 'node:crypto';
import {
  ACTIVE_STATUSES,
  calculateBill,
  canRestaurantMove,
  chatIsOpen,
  depositFor,
  guestCanCancel,
  isActive,
  MOVABLE_STATUSES,
  type Booking,
  type BookingStatus,
  type CreateBookingInput,
  type LiveEvent,
  type Message,
  type PageMeta,
  type Quote,
  type QuoteInput,
  type RestaurantBooking,
  type StatusChangeInput,
} from '@pof/shared';
import type { ClientSession, Filter } from 'mongodb';
import { ObjectId } from 'mongodb';
import type { BookingDoc, BookingLineDoc, Database, MessageDoc, RestaurantDoc, UserDoc } from '../db/collections.ts';
import { inTransaction } from '../db/transaction.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import type { DepositGateway } from '../payments/deposit.ts';
import { recordActivity } from './audit.ts';
import type { LiveFeedService } from './live.ts';
import { createSeatBook } from './seats.ts';
import { isOffered, isOpenToGuests, istText } from './slots.ts';

const PAGE_SIZE = 20;
// No 0/O, 1/I/L: numbers are read aloud at a counter.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const createNumber = () => {
  const chars = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${chars.slice(0, 3)}-${chars.slice(3)}`;
};

const MINUTE = 60_000;
const guestsText = (party: number) => (party === 1 ? '1 guest' : `${party} guests`);

const toBase = (b: BookingDoc, now: Date) => ({
  id: b._id.toHexString(),
  number: b.number,
  status: b.status,
  party: b.party,
  arrivalAt: b.arrivalAt.toISOString(),
  cookAt: new Date(b.arrivalAt.getTime() - b.prepMinutes * MINUTE).toISOString(),
  requestedArrivalAt: b.requestedArrivalAt?.toISOString() ?? null,
  createdAt: b.createdAt.toISOString(),
  note: b.note,
  restaurant: { id: b.restaurantId.toHexString(), ...b.restaurant },
  lines: b.lines.map((l) => ({ itemId: l.itemId.toHexString(), name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.lineTotal })),
  bill: b.bill,
  depositStatus: b.depositStatus,
  history: b.history.map((h) => ({ ...h, at: h.at.toISOString() })),
  canChat: chatIsOpen(b.status, b.arrivalAt, now),
});
const toBooking = (b: BookingDoc, now: Date): Booking => ({
  ...toBase(b, now),
  unread: b.unread.guest,
  canCancel: guestCanCancel(b.status, b.arrivalAt, now),
  canMove: MOVABLE_STATUSES.includes(b.status),
});
const toRestaurantBooking = (b: BookingDoc, now: Date): RestaurantBooking => ({ ...toBase(b, now), unread: b.unread.restaurant, guest: b.guest });
const toMessage = (m: MessageDoc): Message => ({ id: m._id.toHexString(), at: m.at.toISOString(), from: m.from, author: m.author, text: m.text });

function requestHash(input: CreateBookingInput) {
  const lines = [...input.lines].sort((a, b) => a.itemId.localeCompare(b.itemId)).map((l) => [l.itemId, l.quantity]);
  const at = new Date(input.arrivalAt).toISOString();
  return createHash('sha256')
    .update(JSON.stringify([input.restaurantId, input.party, lines, at, input.note]))
    .digest('hex');
}

/** What the guest is told when the restaurant moves their booking on. */
const NEWS: Partial<Record<BookingStatus, (name: string) => string>> = {
  confirmed: (name) => `${name} confirmed your table`,
  preparing: (name) => `${name} has started cooking`,
  ready: (name) => `Your table and food are ready at ${name}`,
  seated: (name) => `Welcome to ${name}. Enjoy your meal`,
  completed: (name) => `Thanks for eating at ${name}`,
  declined: (name) => `${name} could not take your booking`,
  cancelled: (name) => `${name} cancelled your booking`,
  no_show: (name) => `${name} marked your booking as missed`,
};

export function createBookingService(database: Database, deposits: DepositGateway, live: LiveFeedService) {
  const { client, bookings, restaurants, menuItems, messages } = database;
  const seatBook = createSeatBook(database);

  /** Tells both sides. An empty title refreshes a screen without announcing anything. */
  function announce(b: BookingDoc, what: Extract<LiveEvent, { kind: 'booking' }>['what'], toGuest: string, toRestaurant: string) {
    const event = { kind: 'booking', bookingId: b._id.toHexString(), restaurantId: b.restaurantId.toHexString(), what } as const;
    live.publish({ user: b.guestId }, { ...event, title: toGuest });
    live.publish({ restaurant: b.restaurantId }, { ...event, title: toRestaurant });
  }

  async function openRestaurant(id: string, session?: ClientSession): Promise<RestaurantDoc> {
    const doc = await restaurants.findOne({ _id: new ObjectId(id) }, { session });
    if (!doc || !isOpenToGuests(doc)) throw new AppError(404, 'NOT_FOUND', 'This restaurant is not taking guests on PreOrderFood right now.');
    return doc;
  }

  async function replay(guestId: ObjectId, idempotencyKey: string, hash: string) {
    const existing = await bookings.findOne({ guestId, idempotencyKey });
    if (existing && existing.requestHash !== hash) {
      throw conflict('KEY_REUSED', 'This request was already used for a different booking. Review your booking and try again.');
    }
    return existing;
  }

  /** Conditional update: succeeds only if the item can still be sold in this quantity. */
  async function takeItem(restaurantId: ObjectId, line: { itemId: string; quantity: number }, session: ClientSession): Promise<BookingLineDoc> {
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
        short ? `Only ${current.stock} of ${current.name} left.` : `${current?.name ?? 'An item'} is off the menu right now.`,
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

  /** Moves a booking on only if nobody else has moved it first, and undoes its reservations when it ends. */
  async function move(booking: BookingDoc, to: BookingStatus, by: 'guest' | 'restaurant', reason: string, actor: UserDoc): Promise<BookingDoc> {
    const calledOff = to === 'cancelled' || to === 'declined';
    const at = new Date();
    const moved = await inTransaction(client, async (session) => {
      const updated = await bookings.findOneAndUpdate(
        // The arrival time is part of the condition because the seats released below depend on it.
        { _id: booking._id, status: booking.status, arrivalAt: booking.arrivalAt },
        {
          $set: {
            status: to,
            updatedAt: at,
            ...(MOVABLE_STATUSES.includes(to) ? {} : { requestedArrivalAt: null }),
            ...(calledOff ? { depositStatus: 'simulated_returned' as const } : to === 'no_show' ? { depositStatus: 'simulated_kept' as const } : {}),
          },
          $push: { history: { status: to, at, by, ...(reason ? { reason } : {}) } },
        },
        { session, returnDocument: 'after' },
      );
      if (!updated) throw conflict('INVALID_TRANSITION', 'This booking has just been updated. Check its latest status.');
      if (!isActive(to)) await seatBook.release(booking.restaurantId, booking.arrivalAt, booking.party, session);
      if (calledOff) {
        for (const line of booking.lines.filter((l) => l.stockTaken)) {
          await menuItems.updateOne({ _id: line.itemId, stock: { $ne: null } }, { $inc: { stock: line.quantity } }, { session });
        }
      }
      if (by === 'restaurant') {
        await recordActivity(
          database,
          { actor, restaurantId: booking.restaurantId, action: 'booking.status', detail: `${booking.number}: ${booking.status} → ${to}` },
          session,
        );
      }
      return updated;
    });
    if (calledOff) await deposits.giveBack({ reference: booking.depositReference, amount: booking.bill.deposit });
    return moved;
  }

  /** Adds a line to the conversation and counts it as unread for whoever did not cause it. */
  async function say(booking: BookingDoc, from: MessageDoc['from'], author: string, text: string, unreadFor: 'guest' | 'restaurant', at: Date) {
    const message: MessageDoc = { _id: new ObjectId(), bookingId: booking._id, at, from, author, text };
    await messages.insertOne(message);
    await bookings.updateOne({ _id: booking._id }, { $inc: { [`unread.${unreadFor}`]: 1 } });
    return toMessage(message);
  }
  async function sendMessage(booking: BookingDoc, from: 'guest' | 'restaurant', author: string, text: string, now: Date) {
    if (!chatIsOpen(booking.status, booking.arrivalAt, now)) {
      throw conflict('CHAT_CLOSED', 'This conversation has closed. Please call instead.');
    }
    const message = await say(booking, from, author, text, from === 'guest' ? 'restaurant' : 'guest', now);
    announce(
      booking,
      'message',
      from === 'restaurant' ? `${booking.restaurant.name}: ${text}` : '',
      from === 'guest' ? `${booking.guest.name}: ${text}` : '',
    );
    return message;
  }
  const readMessages = async (booking: BookingDoc) =>
    (await messages.find({ bookingId: booking._id }).sort({ at: -1, _id: -1 }).limit(200).toArray()).reverse().map(toMessage);
  const markRead = async (booking: BookingDoc, side: 'guest' | 'restaurant') => {
    await bookings.updateOne({ _id: booking._id }, { $set: { [`unread.${side}`]: 0 } });
  };

  async function mine(user: UserDoc, id: string) {
    const doc = await bookings.findOne({ _id: new ObjectId(id), guestId: user._id });
    if (!doc) throw notFound('That booking');
    return doc;
  }
  async function ours(restaurantId: ObjectId, id: string) {
    const doc = await bookings.findOne({ _id: new ObjectId(id), restaurantId });
    if (!doc) throw notFound('That booking');
    return doc;
  }

  async function page(filter: Filter<BookingDoc>, sort: Record<string, 1 | -1>, pageNumber: number) {
    const [docs, total] = await Promise.all([
      bookings
        .find(filter)
        .sort({ ...sort, _id: 1 })
        .skip((pageNumber - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .toArray(),
      bookings.countDocuments(filter),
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
        if (!item?.available || item.stock === 0) throw conflict('ITEM_UNAVAILABLE', `${item?.name ?? 'An item'} is off the menu right now.`);
        if (item.stock !== null && item.stock < line.quantity) throw conflict('ITEM_UNAVAILABLE', `Only ${item.stock} of ${item.name} left.`);
        return { itemId: line.itemId, name: item.name, unitPrice: item.price, quantity: line.quantity, lineTotal: item.price * line.quantity };
      });
      return { lines, bill: calculateBill(lines, restaurant.taxRateBps) };
    },

    async create(guest: UserDoc, input: CreateBookingInput, idempotencyKey: string, now: Date): Promise<{ booking: Booking; created: boolean }> {
      if (guest.role !== 'customer')
        throw new AppError(403, 'FORBIDDEN', 'Restaurant and admin accounts cannot book tables. Use a customer account.');
      const hash = requestHash(input);
      const earlier = await replay(guest._id, idempotencyKey, hash);
      if (earlier) return { booking: toBooking(earlier, now), created: false };

      const arrivalAt = new Date(input.arrivalAt);
      const requireOffered = (restaurant: RestaurantDoc) => {
        if (!isOffered(restaurant, arrivalAt, now)) throw conflict('SLOT_UNAVAILABLE', 'That arrival time is no longer offered. Choose another.');
      };
      const current = await openRestaurant(input.restaurantId);
      requireOffered(current);
      const restaurantId = current._id;
      const number = createNumber();
      await seatBook.prepare(restaurantId, arrivalAt);

      // The transaction refuses the booking unless its total equals expectedTotal, so this amount is safe to use.
      const amount = depositFor(input.expectedTotal);
      const { reference } = await deposits.collect({ bookingNumber: number, amount });
      let booking: BookingDoc;
      try {
        booking = await inTransaction(client, async (session) => {
          const restaurant = await openRestaurant(input.restaurantId, session);
          requireOffered(restaurant);
          const lines: BookingLineDoc[] = [];
          for (const line of input.lines) lines.push(await takeItem(restaurantId, line, session));
          const bill = calculateBill(lines, restaurant.taxRateBps);
          if (bill.total !== input.expectedTotal) throw conflict('PRICE_CHANGED', 'A price has changed. Check the new total before you book.');
          await seatBook.take(restaurant, arrivalAt, input.party, session);

          const doc: BookingDoc = {
            _id: new ObjectId(),
            number,
            guestId: guest._id,
            guest: { name: guest.name, phone: guest.phone },
            restaurantId,
            restaurant: {
              slug: restaurant.slug,
              name: restaurant.name,
              address: restaurant.address,
              phone: restaurant.phone,
              photo: restaurant.photo,
            },
            party: input.party,
            arrivalAt,
            prepMinutes: restaurant.prepMinutes,
            requestedArrivalAt: null,
            lines,
            bill,
            depositStatus: 'simulated_paid',
            depositReference: reference,
            note: input.note,
            status: 'requested',
            history: [{ status: 'requested', at: now, by: 'guest' }],
            unread: { guest: 0, restaurant: 0 },
            idempotencyKey,
            requestHash: hash,
            isSample: false,
            createdAt: now,
            updatedAt: now,
          };
          await bookings.insertOne(doc, { session });
          return doc;
        });
      } catch (error) {
        await deposits.giveBack({ reference, amount });
        // A twin request may have won the race and used the last seats or portion for this very booking.
        const twin = await replay(guest._id, idempotencyKey, hash);
        if (twin) return { booking: toBooking(twin, now), created: false };
        throw error;
      }
      announce(booking, 'new', '', `New booking: ${guest.name}, ${guestsText(booking.party)}, ${istText(arrivalAt)}`);
      return { booking: toBooking(booking, now), created: true };
    },

    async listMine(user: UserDoc, query: { view: 'active' | 'past'; page: number }, now: Date) {
      const { docs, meta } = await page(
        { guestId: user._id, status: statusFilter(query.view) },
        { arrivalAt: query.view === 'active' ? 1 : -1 },
        query.page,
      );
      return { data: docs.map((doc) => toBooking(doc, now)), meta };
    },
    getMine: async (user: UserDoc, id: string, now: Date) => toBooking(await mine(user, id), now),

    async cancelMine(user: UserDoc, id: string, now: Date) {
      const doc = await mine(user, id);
      if (!guestCanCancel(doc.status, doc.arrivalAt, now)) {
        throw conflict('CANCEL_CLOSED', `It is too late to cancel here. Message ${doc.restaurant.name} or call ${doc.restaurant.phone}.`);
      }
      const moved = await move(doc, 'cancelled', 'guest', '', user);
      announce(moved, 'status', '', `${doc.guest.name} cancelled ${istText(doc.arrivalAt)}`);
      return toBooking(moved, now);
    },

    /** The guest asks; nothing moves until the restaurant agrees. */
    async requestTime(user: UserDoc, id: string, wanted: Date, now: Date) {
      const doc = await mine(user, id);
      if (!MOVABLE_STATUSES.includes(doc.status)) throw conflict('INVALID_TRANSITION', 'The time of this booking can no longer change.');
      if (wanted.getTime() === doc.arrivalAt.getTime()) {
        throw new AppError(422, 'VALIDATION_FAILED', 'Choose a different time.', { arrivalAt: 'This is your current time' });
      }
      const restaurant = await openRestaurant(doc.restaurantId.toHexString());
      // Coming later never rushes the kitchen, so only an earlier time needs the full cooking notice.
      const earliest = wanted > doc.arrivalAt ? now.getTime() : undefined;
      if (!isOffered(restaurant, wanted, now, earliest))
        throw conflict('SLOT_UNAVAILABLE', 'The restaurant is not serving at that time. Choose another.');
      const updated = await bookings.findOneAndUpdate(
        { _id: doc._id, status: doc.status, arrivalAt: doc.arrivalAt },
        { $set: { requestedArrivalAt: wanted, updatedAt: now } },
        { returnDocument: 'after' },
      );
      if (!updated) throw conflict('INVALID_TRANSITION', 'This booking has just been updated. Check its latest status.');
      const text = `${doc.guest.name} asked to arrive ${istText(wanted)} instead of ${istText(doc.arrivalAt)}.`;
      await say(updated, 'system', '', text, 'restaurant', now);
      announce(updated, 'time', '', text);
      return toBooking(updated, now);
    },

    async answerTime(actor: UserDoc, restaurantId: ObjectId, id: string, accept: boolean, now: Date) {
      const doc = await ours(restaurantId, id);
      const wanted = doc.requestedArrivalAt;
      if (!wanted) throw conflict('INVALID_TRANSITION', 'There is no new time to answer.');
      const condition = { _id: doc._id, status: doc.status, arrivalAt: doc.arrivalAt, requestedArrivalAt: wanted };
      let updated: BookingDoc | null;
      if (accept) {
        if (wanted <= now) throw conflict('SLOT_UNAVAILABLE', 'That time has already passed. Ask the guest for another.');
        await seatBook.prepare(restaurantId, wanted);
        updated = await inTransaction(client, async (session) => {
          const restaurant = await restaurants.findOne({ _id: restaurantId }, { session });
          if (!restaurant) throw notFound('That restaurant');
          // Released first, because the two visits may overlap and must not compete with each other.
          await seatBook.release(restaurantId, doc.arrivalAt, doc.party, session);
          await seatBook.take(restaurant, wanted, doc.party, session);
          const moved = await bookings.findOneAndUpdate(
            condition,
            { $set: { arrivalAt: wanted, requestedArrivalAt: null, updatedAt: now } },
            { session, returnDocument: 'after' },
          );
          if (!moved) throw conflict('INVALID_TRANSITION', 'This booking has just been updated. Check its latest status.');
          await recordActivity(
            database,
            { actor, restaurantId, action: 'booking.time', detail: `${doc.number}: ${istText(doc.arrivalAt)} → ${istText(wanted)}` },
            session,
          );
          return moved;
        });
      } else {
        updated = await bookings.findOneAndUpdate(condition, { $set: { requestedArrivalAt: null, updatedAt: now } }, { returnDocument: 'after' });
      }
      if (!updated) throw conflict('INVALID_TRANSITION', 'This booking has just been updated. Check its latest status.');
      const text = accept
        ? `${doc.restaurant.name} agreed. Your new time is ${istText(wanted)}.`
        : `${doc.restaurant.name} could not change the time. It stays ${istText(doc.arrivalAt)}.`;
      await say(updated, 'system', '', text, 'guest', now);
      announce(updated, 'time', text, '');
      return toRestaurantBooking(updated, now);
    },

    async listForRestaurant(restaurantId: ObjectId, query: { view: 'active' | 'past'; page: number }, now: Date) {
      const { docs, meta } = await page(
        { restaurantId, status: statusFilter(query.view) },
        { arrivalAt: query.view === 'active' ? 1 : -1 },
        query.page,
      );
      return { data: docs.map((doc) => toRestaurantBooking(doc, now)), meta };
    },
    async listAll(query: { view: 'active' | 'past'; page: number }, now: Date) {
      const { docs, meta } = await page({ status: statusFilter(query.view) }, { arrivalAt: query.view === 'active' ? 1 : -1 }, query.page);
      return { data: docs.map((doc) => toRestaurantBooking(doc, now)), meta };
    },

    async changeStatus(actor: UserDoc, restaurantId: ObjectId, id: string, input: StatusChangeInput, now: Date) {
      const doc = await ours(restaurantId, id);
      if (!canRestaurantMove(doc.status, input.to))
        throw conflict('INVALID_TRANSITION', `A booking that is ${doc.status} cannot become ${input.to}.`);
      if (input.to === 'no_show' && now < doc.arrivalAt)
        throw conflict('INVALID_TRANSITION', 'Wait until the arrival time before marking a no-show.');
      const moved = await move(doc, input.to, 'restaurant', input.reason, actor);
      announce(moved, 'status', NEWS[input.to]?.(doc.restaurant.name) ?? '', '');
      return toRestaurantBooking(moved, now);
    },

    /* ---------- Conversation ---------- */

    myMessages: async (user: UserDoc, id: string) => readMessages(await mine(user, id)),
    sendMine: async (user: UserDoc, id: string, text: string, now: Date) => sendMessage(await mine(user, id), 'guest', user.name, text, now),
    readMine: async (user: UserDoc, id: string) => markRead(await mine(user, id), 'guest'),
    ourMessages: async (restaurantId: ObjectId, id: string) => readMessages(await ours(restaurantId, id)),
    async sendOurs(restaurantId: ObjectId, id: string, text: string, now: Date) {
      const booking = await ours(restaurantId, id);
      return sendMessage(booking, 'restaurant', booking.restaurant.name, text, now);
    },
    readOurs: async (restaurantId: ObjectId, id: string) => markRead(await ours(restaurantId, id), 'restaurant'),
    /** For an emergency: one message to everyone with a booking still to come. */
    async broadcast(restaurantId: ObjectId, text: string, now: Date) {
      const docs = await bookings
        .find({ restaurantId, status: { $in: [...ACTIVE_STATUSES] } })
        .limit(500)
        .toArray();
      // In groups: one by one is slow with many bookings, and all at once would crowd out other requests.
      for (let i = 0; i < docs.length; i += 10)
        await Promise.all(docs.slice(i, i + 10).map((doc) => sendMessage(doc, 'restaurant', doc.restaurant.name, text, now)));
      return docs.length;
    },
  };
}
export type BookingService = ReturnType<typeof createBookingService>;
