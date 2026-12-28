import type {
  ActivityEvent,
  MenuItemInput,
  MenuItemPatch,
  PageMeta,
  RestaurantInput,
  RestaurantPatch,
  SettingsPatch,
  StaffMember,
  StaffRestaurant,
} from '@pof/shared';
import { MongoServerError, ObjectId } from 'mongodb';
import type { Database, MenuItemDoc, RestaurantDoc, UserDoc } from '../db/collections.ts';
import { AppError, conflict, forbidden, notFound } from '../errors.ts';
import { recordActivity } from './audit.ts';
import { toMenuItem } from './browse.ts';

const ACTIVITY_PAGE = 30;
const ADMIN_PAGE = 50;

const toStaffRestaurant = (r: RestaurantDoc): StaffRestaurant => ({
  id: r._id.toHexString(),
  slug: r.slug,
  name: r.name,
  cuisine: r.cuisine,
  area: r.area,
  address: r.address,
  phone: r.phone,
  description: r.description,
  taxRateBps: r.taxRateBps,
  active: r.active,
  acceptingOrders: r.acceptingOrders,
  hours: r.hours,
  leadMinutes: r.leadMinutes,
  daysAhead: r.daysAhead,
  slotCapacity: r.slotCapacity,
  isSample: r.isSample,
});
const toStaffMember = (u: UserDoc): StaffMember => ({ id: u._id.toHexString(), name: u.name, email: u.email });
const changed = (patch: object) =>
  Object.entries(patch)
    .map(([key, value]) => (typeof value === 'object' && value !== null ? key : `${key} = ${String(value)}`))
    .join(', ');

/** The per-kitchen permission check used by every staff route. */
export function assertKitchenAccess(user: UserDoc, restaurantId: ObjectId) {
  const assigned = user.role === 'staff' && user.restaurantIds.some((id) => id.equals(restaurantId));
  if (user.role !== 'admin' && !assigned) throw forbidden();
}

export function createKitchenService(database: Database) {
  const { restaurants, menuItems, users } = database;

  async function patchRestaurant(actor: UserDoc, restaurantId: ObjectId, patch: SettingsPatch | RestaurantPatch, action: string) {
    const updated = await restaurants.findOneAndUpdate(
      { _id: restaurantId },
      { $set: { ...patch, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!updated) throw notFound('That kitchen');
    await recordActivity(database, { actor, restaurantId, action, detail: `${updated.name}: ${changed(patch)}` });
    return toStaffRestaurant(updated);
  }

  return {
    async mine(user: UserDoc) {
      const filter = user.role === 'admin' ? {} : { _id: { $in: user.restaurantIds } };
      return (await restaurants.find(filter).sort({ name: 1 }).limit(200).toArray()).map(toStaffRestaurant);
    },
    async one(restaurantId: ObjectId) {
      const doc = await restaurants.findOne({ _id: restaurantId });
      if (!doc) throw notFound('That kitchen');
      return toStaffRestaurant(doc);
    },
    updateSettings: (actor: UserDoc, id: ObjectId, patch: SettingsPatch) => patchRestaurant(actor, id, patch, 'kitchen.settings'),

    async menu(restaurantId: ObjectId) {
      return (await menuItems.find({ restaurantId, archived: false }).sort({ section: 1, name: 1 }).limit(300).toArray()).map(toMenuItem);
    },
    async addItem(actor: UserDoc, restaurantId: ObjectId, input: MenuItemInput) {
      const now = new Date();
      if (!(await restaurants.findOne({ _id: restaurantId }))) throw notFound('That kitchen');
      const item: MenuItemDoc = { _id: new ObjectId(), restaurantId, ...input, archived: false, isSample: false, createdAt: now, updatedAt: now };
      await menuItems.insertOne(item);
      await recordActivity(database, { actor, restaurantId, action: 'menu.add', detail: item.name });
      return toMenuItem(item);
    },
    async updateItem(actor: UserDoc, restaurantId: ObjectId, itemId: ObjectId, patch: MenuItemPatch) {
      const updated = await menuItems.findOneAndUpdate(
        { _id: itemId, restaurantId, archived: false },
        { $set: { ...patch, updatedAt: new Date() } },
        { returnDocument: 'after' },
      );
      if (!updated) throw notFound('That menu item');
      await recordActivity(database, { actor, restaurantId, action: 'menu.update', detail: `${updated.name}: ${changed(patch)}` });
      return toMenuItem(updated);
    },
    /** Archived rather than deleted. Past orders hold their own copy of the name and price. */
    async archiveItem(actor: UserDoc, restaurantId: ObjectId, itemId: ObjectId) {
      const item = await menuItems.findOneAndUpdate(
        { _id: itemId, restaurantId, archived: false },
        { $set: { archived: true, updatedAt: new Date() } },
      );
      if (!item) throw notFound('That menu item');
      await recordActivity(database, { actor, restaurantId, action: 'menu.remove', detail: item.name });
    },

    async allRestaurants(page: number) {
      const [docs, total] = await Promise.all([
        restaurants
          .find()
          .sort({ name: 1, _id: 1 })
          .skip((page - 1) * ADMIN_PAGE)
          .limit(ADMIN_PAGE)
          .toArray(),
        restaurants.countDocuments(),
      ]);
      return { data: docs.map(toStaffRestaurant), meta: { page, pageSize: ADMIN_PAGE, total } satisfies PageMeta };
    },
    /** New kitchens start paused, with ordinary hours, so nobody can order before a menu exists. */
    async createRestaurant(actor: UserDoc, input: RestaurantInput) {
      const now = new Date();
      const doc: RestaurantDoc = {
        _id: new ObjectId(),
        ...input,
        active: true,
        acceptingOrders: false,
        hours: Array.from({ length: 7 }, () => ({ open: 660, close: 1320 })),
        leadMinutes: 30,
        daysAhead: 2,
        slotCapacity: 6,
        isSample: false,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await restaurants.insertOne(doc);
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) {
          throw new AppError(409, 'SLUG_TAKEN', 'Another kitchen uses that web address.', { slug: 'Already in use' });
        }
        throw error;
      }
      await recordActivity(database, { actor, restaurantId: doc._id, action: 'kitchen.create', detail: doc.name });
      return toStaffRestaurant(doc);
    },
    updateRestaurant: (actor: UserDoc, id: ObjectId, patch: RestaurantPatch) => patchRestaurant(actor, id, patch, 'kitchen.update'),

    async staffOf(restaurantId: ObjectId) {
      return (await users.find({ restaurantIds: restaurantId }).sort({ name: 1 }).limit(100).toArray()).map(toStaffMember);
    },
    async assignStaff(actor: UserDoc, restaurantId: ObjectId, email: string) {
      const restaurant = await restaurants.findOne({ _id: restaurantId });
      if (!restaurant) throw notFound('That kitchen');
      const target = await users.findOne({ email });
      if (!target) throw new AppError(404, 'NOT_FOUND', 'Nobody has registered with that email yet.', { email: 'No account found' });
      if (target.role === 'admin') throw conflict('CONFLICT', 'Admins already have access to every kitchen.');
      await users.updateOne(
        { _id: target._id, role: { $ne: 'admin' } },
        { $set: { role: 'staff', updatedAt: new Date() }, $addToSet: { restaurantIds: restaurantId } },
      );
      await recordActivity(database, { actor, restaurantId, action: 'staff.assign', detail: `${target.name} → ${restaurant.name}` });
      return toStaffMember(target);
    },
    /** Someone with no kitchens left becomes a customer again. */
    async removeStaff(actor: UserDoc, restaurantId: ObjectId, userId: ObjectId) {
      const result = await users.findOneAndUpdate({ _id: userId, role: 'staff', restaurantIds: restaurantId }, [
        { $set: { restaurantIds: { $setDifference: ['$restaurantIds', [restaurantId]] }, updatedAt: '$$NOW' } },
        { $set: { role: { $cond: [{ $eq: [{ $size: '$restaurantIds' }, 0] }, 'customer', 'staff'] } } },
      ]);
      if (!result) throw notFound('That staff member');
      await recordActivity(database, { actor, restaurantId, action: 'staff.remove', detail: result.name });
    },
    async activity(page: number) {
      const [docs, total] = await Promise.all([
        database.audit
          .find()
          .sort({ at: -1, _id: -1 })
          .skip((page - 1) * ACTIVITY_PAGE)
          .limit(ACTIVITY_PAGE)
          .toArray(),
        database.audit.estimatedDocumentCount(),
      ]);
      const data: ActivityEvent[] = docs.map((d) => ({
        id: d._id.toHexString(),
        at: d.at.toISOString(),
        actor: d.actor,
        action: d.action,
        detail: d.detail,
      }));
      return { data, meta: { page, pageSize: ACTIVITY_PAGE, total } satisfies PageMeta };
    },
  };
}
