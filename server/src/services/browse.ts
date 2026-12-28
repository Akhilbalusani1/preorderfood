import type { MenuItem, PageMeta, RestaurantDetail, RestaurantSummary, Slot } from '@pof/shared';
import type { Filter, ObjectId } from 'mongodb';
import type { Database, MenuItemDoc, RestaurantDoc } from '../db/collections.ts';
import { notFound } from '../errors.ts';
import { pickupDates, slotStarts } from './slots.ts';

const PAGE_SIZE = 20;
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const slotKey = (restaurantId: ObjectId, startsAt: Date) => `${restaurantId.toHexString()}:${startsAt.toISOString()}`;

export const toMenuItem = (item: MenuItemDoc): MenuItem => ({
  id: item._id.toHexString(),
  name: item.name,
  description: item.description,
  section: item.section,
  price: item.price,
  diet: item.diet,
  available: item.available,
  stock: item.stock,
});

const toSummary = (r: RestaurantDoc, nextPickupAt: Date | undefined): RestaurantSummary => ({
  id: r._id.toHexString(),
  slug: r.slug,
  name: r.name,
  cuisine: r.cuisine,
  area: r.area,
  description: r.description,
  acceptingOrders: r.acceptingOrders,
  nextPickupAt: nextPickupAt?.toISOString() ?? null,
});

export function createBrowseService({ restaurants, menuItems, slots }: Database) {
  /** One query for every kitchen on the page, rather than one per kitchen. */
  async function nextPickups(docs: RestaurantDoc[], now: Date) {
    const busy = await slots
      .find({ startsAt: { $gte: now }, restaurantId: { $in: docs.map((d) => d._id) } }, { projection: { booked: 1 } })
      .toArray();
    const booked = new Map(busy.map((slot) => [slot._id, slot.booked]));
    return docs.map((doc) => {
      for (const date of pickupDates(doc, now)) {
        const free = slotStarts(doc, date, now).find((at) => (booked.get(slotKey(doc._id, at)) ?? 0) < doc.slotCapacity);
        if (free) return free;
      }
      return undefined;
    });
  }

  async function activeBySlug(slug: string) {
    const doc = await restaurants.findOne({ slug, active: true });
    if (!doc) throw notFound('That kitchen');
    return doc;
  }

  return {
    async list(query: { q: string; cuisine: string; page: number }, now: Date) {
      const filter: Filter<RestaurantDoc> = { active: true };
      if (query.cuisine) filter.cuisine = query.cuisine;
      if (query.q) {
        const pattern = { $regex: escapeRegex(query.q), $options: 'i' };
        filter.$or = [{ name: pattern }, { cuisine: pattern }, { area: pattern }];
      }
      const [docs, total, cuisines] = await Promise.all([
        restaurants
          .find(filter)
          .sort({ name: 1, _id: 1 })
          .skip((query.page - 1) * PAGE_SIZE)
          .limit(PAGE_SIZE)
          .toArray(),
        restaurants.countDocuments(filter),
        restaurants.distinct('cuisine', { active: true }),
      ]);
      const next = await nextPickups(docs, now);
      const meta: PageMeta & { cuisines: string[] } = { page: query.page, pageSize: PAGE_SIZE, total, cuisines };
      return { data: docs.map((doc, i) => toSummary(doc, next[i])), meta };
    },

    async detail(slug: string, now: Date): Promise<RestaurantDetail> {
      const doc = await activeBySlug(slug);
      const [items, [next]] = await Promise.all([
        menuItems.find({ restaurantId: doc._id, archived: false }).sort({ section: 1, name: 1 }).limit(300).toArray(),
        nextPickups([doc], now),
      ]);
      return {
        ...toSummary(doc, next),
        address: doc.address,
        phone: doc.phone,
        hours: doc.hours,
        leadMinutes: doc.leadMinutes,
        taxRateBps: doc.taxRateBps,
        pickupDates: pickupDates(doc, now),
        menu: items.map(toMenuItem),
      };
    },

    async slotsOn(slug: string, date: string, now: Date): Promise<Slot[]> {
      const doc = await activeBySlug(slug);
      const starts = slotStarts(doc, date, now);
      const taken = await slots.find({ _id: { $in: starts.map((at) => slotKey(doc._id, at)) }, booked: { $gte: doc.slotCapacity } }).toArray();
      const full = new Set(taken.map((slot) => slot._id));
      return starts.map((at) => ({ startsAt: at.toISOString(), full: full.has(slotKey(doc._id, at)) }));
    },
  };
}
