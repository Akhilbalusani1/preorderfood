import type { MenuItem, PageMeta, RestaurantDetail, RestaurantSummary, Slot } from '@pof/shared';
import type { Filter } from 'mongodb';
import type { Database, MenuItemDoc, RestaurantDoc } from '../db/collections.ts';
import { AppError } from '../errors.ts';
import { createSeatBook, hasRoom } from './seats.ts';
import { arrivalDates, arrivalTimes } from './slots.ts';

const PAGE_SIZE = 20;
const TYPICAL_PARTY = 2;
const OPEN = { status: 'approved', visible: true } as const;
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const toMenuItem = (item: MenuItemDoc): MenuItem => ({
  id: item._id.toHexString(),
  name: item.name,
  description: item.description,
  section: item.section,
  price: item.price,
  diet: item.diet,
  photo: item.photo,
  available: item.available,
  stock: item.stock,
});

const toSummary = (r: RestaurantDoc, nextArrivalAt: Date | undefined): RestaurantSummary => ({
  id: r._id.toHexString(),
  slug: r.slug,
  name: r.name,
  cuisine: r.cuisine,
  area: r.area,
  description: r.description,
  photo: r.photo,
  nextArrivalAt: nextArrivalAt?.toISOString() ?? null,
});

export function createBrowseService(database: Database) {
  const { restaurants, menuItems } = database;
  const seatBook = createSeatBook(database);

  async function nextArrivals(docs: RestaurantDoc[], now: Date) {
    const taken = await seatBook.takenFrom(
      docs.map((doc) => doc._id),
      now,
    );
    return docs.map((doc) => {
      for (const date of arrivalDates(doc, now)) {
        const free = arrivalTimes(doc, date, now).find((at) => hasRoom(taken, doc, at, TYPICAL_PARTY));
        if (free) return free;
      }
      return undefined;
    });
  }

  async function openBySlug(slug: string) {
    const doc = await restaurants.findOne({ slug, ...OPEN });
    // The same answer whether it is unknown, unapproved or switched off by its owner.
    if (!doc) throw new AppError(404, 'NOT_FOUND', 'This restaurant is not taking guests on PreOrderFood right now.');
    return doc;
  }

  return {
    async list(query: { q: string; cuisine: string; page: number }, now: Date) {
      const filter: Filter<RestaurantDoc> = { ...OPEN };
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
        restaurants.distinct('cuisine', OPEN),
      ]);
      const next = await nextArrivals(docs, now);
      const meta: PageMeta & { cuisines: string[] } = { page: query.page, pageSize: PAGE_SIZE, total, cuisines };
      return { data: docs.map((doc, i) => toSummary(doc, next[i])), meta };
    },

    async detail(slug: string, now: Date): Promise<RestaurantDetail> {
      const doc = await openBySlug(slug);
      const [items, [next]] = await Promise.all([
        menuItems.find({ restaurantId: doc._id, archived: false }).sort({ section: 1, name: 1 }).limit(300).toArray(),
        nextArrivals([doc], now),
      ]);
      const dates = arrivalDates(doc, now);
      return {
        ...toSummary(doc, next),
        address: doc.address,
        phone: doc.phone,
        hours: doc.hours,
        prepMinutes: doc.prepMinutes,
        taxRateBps: doc.taxRateBps,
        arrivalDates: dates,
        holidays: doc.holidays.filter((holiday) => dates.includes(holiday.date)),
        menu: items.map(toMenuItem),
      };
    },

    async slotsOn(slug: string, date: string, party: number, now: Date): Promise<Slot[]> {
      const doc = await openBySlug(slug);
      const taken = await seatBook.takenFrom([doc._id], now);
      return arrivalTimes(doc, date, now).map((at) => ({ startsAt: at.toISOString(), full: !hasRoom(taken, doc, at, party) }));
    },
  };
}
