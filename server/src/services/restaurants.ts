import type {
  Account,
  ActivityEvent,
  AdminOverview,
  AdminRestaurantPatch,
  JoinInput,
  ManagedRestaurant,
  ManageRestaurantPatch,
  MenuItemInput,
  MenuItemPatch,
  PageMeta,
  Person,
  RestaurantStatus,
  ReviewInput,
} from '@pof/shared';
import { ACTIVE_STATUSES } from '@pof/shared';
import type { Filter } from 'mongodb';
import { Binary, MongoServerError, ObjectId } from 'mongodb';
import type { Database, MenuItemDoc, RestaurantDoc, UserDoc } from '../db/collections.ts';
import { inTransaction } from '../db/transaction.ts';
import { AppError, conflict, forbidden, notFound } from '../errors.ts';
import type { Mailer } from '../mail/mailer.ts';
import { recordActivity } from './audit.ts';
import type { AuthService } from './auth.ts';
import { toMenuItem } from './browse.ts';
import type { LiveFeedService } from './live.ts';

const ACTIVITY_PAGE = 30;
const ADMIN_PAGE = 50;
const MAX_PHOTOS = 400;
const DEFAULT_TAX_BPS = 500;
/** Checked by an admin at sign-up, so an owner cannot change them once approved. */
const IDENTITY = ['name', 'area', 'address', 'licence'] as const;

const toManaged = (r: RestaurantDoc): ManagedRestaurant => ({
  id: r._id.toHexString(),
  slug: r.slug,
  name: r.name,
  cuisine: r.cuisine,
  area: r.area,
  address: r.address,
  phone: r.phone,
  description: r.description,
  photo: r.photo,
  licence: r.licence,
  taxRateBps: r.taxRateBps,
  status: r.status,
  reviewNote: r.reviewNote,
  visible: r.visible,
  hours: r.hours,
  holidays: r.holidays,
  prepMinutes: r.prepMinutes,
  daysAhead: r.daysAhead,
  seats: r.seats,
  isSample: r.isSample,
  createdAt: r.createdAt.toISOString(),
});
const toPerson = (u: UserDoc): Person => ({ id: u._id.toHexString(), name: u.name, email: u.email, phone: u.phone });
const changed = (patch: object) =>
  Object.entries(patch)
    .map(([key, value]) => (typeof value === 'object' && value !== null ? key : `${key} = ${String(value)}`))
    .join(', ');
const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '') || 'restaurant';

/** Reads the file's own signature: the type a browser claims is not evidence. */
export function imageType(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** The per-restaurant permission check used by every management route. */
export function assertRestaurantAccess(user: UserDoc, restaurantId: ObjectId) {
  const assigned = user.role === 'restaurant' && user.restaurantIds.some((id) => id.equals(restaurantId));
  if (user.role !== 'admin' && !assigned) throw forbidden();
}

export function createRestaurantService(database: Database, auth: AuthService, mailer: Mailer, live: LiveFeedService, publicUrl: string) {
  const { client, restaurants, menuItems, users, sessions, bookings, photos } = database;

  async function find(restaurantId: ObjectId) {
    const doc = await restaurants.findOne({ _id: restaurantId });
    if (!doc) throw notFound('That restaurant');
    return doc;
  }
  const refresh = (doc: RestaurantDoc, title = '') => {
    const event = { kind: 'restaurant', restaurantId: doc._id.toHexString(), title } as const;
    live.publish({ restaurant: doc._id }, event);
  };
  async function save(actor: UserDoc, doc: RestaurantDoc, patch: Partial<RestaurantDoc>, action: string) {
    const updated = await restaurants.findOneAndUpdate(
      { _id: doc._id, status: doc.status },
      { $set: { ...patch, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!updated) throw conflict('CONFLICT', 'This restaurant has just been updated. Reload and try again.');
    await recordActivity(database, { actor, restaurantId: doc._id, action, detail: `${updated.name}: ${changed(patch)}` });
    refresh(updated);
    return toManaged(updated);
  }
  const peopleOf = (restaurantId: ObjectId) => users.find({ restaurantIds: restaurantId }).sort({ name: 1 }).limit(100).toArray();
  async function emailOwners(doc: RestaurantDoc, subject: string, body: (owner: UserDoc) => string) {
    for (const owner of await peopleOf(doc._id)) await mailer.send(owner.email, subject, body(owner));
  }
  async function askForReview(doc: RestaurantDoc, owner: Pick<UserDoc, 'name' | 'email' | 'phone'>, again: boolean) {
    await mailer.sendToAdmins(
      `${again ? 'Sent again' : 'New restaurant'}: ${doc.name}, ${doc.area}`,
      [
        `${doc.name} ${again ? 'has updated its details and asks for another look' : 'wants to join PreOrderFood'}.`,
        '',
        `Restaurant: ${doc.name}`,
        `Cuisine: ${doc.cuisine}`,
        `Address: ${doc.address}, ${doc.area}`,
        `Restaurant phone: ${doc.phone}`,
        `Seats: ${doc.seats}`,
        `FSSAI licence: ${doc.licence || 'not given'}`,
        `About: ${doc.description || 'nothing written'}`,
        '',
        `Owner: ${owner.name}`,
        `Owner email: ${owner.email}`,
        `Owner phone: ${owner.phone}`,
        '',
        'Customers cannot see it until you accept it. Review it here:',
        `${publicUrl}/admin/requests`,
      ].join('\n'),
    );
    const event = { kind: 'restaurant', restaurantId: doc._id.toHexString(), title: `${doc.name} is waiting for approval` } as const;
    live.publish('admins', event);
  }

  return {
    /* ---------- Sign-up ---------- */

    /** Creates the owner and the restaurant together. It stays hidden until an admin approves it. */
    async join(input: JoinInput) {
      const now = new Date();
      const restaurantId = new ObjectId();
      const owner = await auth.prepareUser(input.owner, 'restaurant', [restaurantId]);
      const base: Omit<RestaurantDoc, 'slug'> = {
        _id: restaurantId,
        ...input.restaurant,
        taxRateBps: DEFAULT_TAX_BPS,
        status: 'pending',
        reviewNote: '',
        visible: true,
        hours: Array.from({ length: 7 }, () => ({ open: 660, close: 1320 })),
        holidays: [],
        prepMinutes: 30,
        daysAhead: 7,
        isSample: false,
        createdAt: now,
        updatedAt: now,
      };
      const slug = slugify(input.restaurant.name);
      for (let attempt = 0; ; attempt += 1) {
        const doc: RestaurantDoc = { ...base, slug: attempt === 0 ? slug : `${slug}-${restaurantId.toHexString().slice(-4 - attempt)}` };
        try {
          await inTransaction(client, async (session) => {
            await users.insertOne(owner, { session });
            await restaurants.insertOne(doc, { session });
          });
        } catch (error) {
          const slugTaken = error instanceof MongoServerError && error.code === 11000 && 'slug' in ((error.keyPattern as object | undefined) ?? {});
          if (slugTaken && attempt < 3) continue;
          throw auth.explainDuplicate(error);
        }
        await askForReview(doc, owner, false);
        await mailer.send(
          owner.email,
          `We have your request for ${doc.name}`,
          `Hello ${owner.name},\n\nThank you for signing up ${doc.name}. We are checking the details and will email you when that is done.\n\nMeanwhile you can add your dishes, prices and timings, so you are ready on day one:\n${publicUrl}/manage`,
        );
        return { user: owner, session: await auth.openSession(owner._id) };
      }
    },
    async resubmit(actor: UserDoc, restaurantId: ObjectId) {
      const doc = await find(restaurantId);
      if (doc.status !== 'declined') throw conflict('CONFLICT', 'Only a declined restaurant can be sent again.');
      const saved = await save(actor, doc, { status: 'pending', reviewNote: '' }, 'restaurant.resubmit');
      await askForReview({ ...doc, status: 'pending' }, actor, true);
      return saved;
    },
    async review(actor: UserDoc, restaurantId: ObjectId, { decision, note }: ReviewInput) {
      const doc = await find(restaurantId);
      if (doc.status !== 'pending') throw conflict('CONFLICT', 'This request has already been answered.');
      const approve = decision === 'approve';
      const saved = await save(
        actor,
        doc,
        { status: approve ? 'approved' : 'declined', reviewNote: note },
        approve ? 'restaurant.approve' : 'restaurant.decline',
      );
      refresh(doc, approve ? `${doc.name} is approved. Customers can find you now.` : `${doc.name} was not approved. See what to change.`);
      await emailOwners(doc, approve ? `${doc.name} is live on PreOrderFood` : `${doc.name} needs a change before it can go live`, (owner) =>
        approve
          ? `Hello ${owner.name},\n\nGood news: ${doc.name} is approved and customers can now book tables and order ahead.${note ? `\n\nA note from us: ${note}` : ''}\n\nYour dashboard:\n${publicUrl}/manage`
          : `Hello ${owner.name},\n\nWe could not approve ${doc.name} yet.\n\nReason: ${note}\n\nYou can update the details and send them again:\n${publicUrl}/manage`,
      );
      return saved;
    },

    /* ---------- Running a restaurant ---------- */

    async mine(user: UserDoc) {
      const filter = user.role === 'admin' ? {} : { _id: { $in: user.restaurantIds } };
      // An owner's first restaurant opens first.
      return (
        await restaurants
          .find(filter)
          .sort(user.role === 'admin' ? { name: 1 } : { createdAt: 1, _id: 1 })
          .limit(200)
          .toArray()
      ).map(toManaged);
    },
    one: async (restaurantId: ObjectId) => toManaged(await find(restaurantId)),
    async update(actor: UserDoc, restaurantId: ObjectId, patch: ManageRestaurantPatch) {
      const doc = await find(restaurantId);
      const locked = doc.status === 'approved' || doc.status === 'suspended';
      if (actor.role !== 'admin' && locked && IDENTITY.some((key) => patch[key] !== undefined && patch[key] !== doc[key])) {
        throw conflict('CONFLICT', 'Name, area, address and licence were checked by our team. Ask us to change them.');
      }
      return save(actor, doc, patch, patch.visible === undefined ? 'restaurant.settings' : patch.visible ? 'restaurant.show' : 'restaurant.hide');
    },
    async addPhoto(restaurantId: ObjectId, data: Buffer) {
      const type = imageType(data);
      if (!type) throw new AppError(422, 'VALIDATION_FAILED', 'Use a JPEG, PNG or WebP photo.', { photo: 'Not a supported photo' });
      if ((await photos.countDocuments({ restaurantId }, { limit: MAX_PHOTOS })) >= MAX_PHOTOS) {
        throw conflict('CONFLICT', 'This restaurant has reached its photo limit.');
      }
      const _id = new ObjectId();
      await photos.insertOne({ _id, restaurantId, type, data: new Binary(data), createdAt: new Date() });
      return { photo: `/api/v1/photos/${_id.toHexString()}` };
    },
    async photo(id: ObjectId) {
      const doc = await photos.findOne({ _id: id });
      if (!doc) throw notFound('That photo');
      return { type: doc.type, data: Buffer.from(doc.data.buffer) };
    },

    /* ---------- Menu ---------- */

    async menu(restaurantId: ObjectId) {
      return (await menuItems.find({ restaurantId, archived: false }).sort({ section: 1, name: 1 }).limit(300).toArray()).map(toMenuItem);
    },
    async addItem(actor: UserDoc, restaurantId: ObjectId, input: MenuItemInput) {
      const now = new Date();
      await find(restaurantId);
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
      if (!updated) throw notFound('That dish');
      await recordActivity(database, { actor, restaurantId, action: 'menu.update', detail: `${updated.name}: ${changed(patch)}` });
      return toMenuItem(updated);
    },
    /** Archived rather than deleted. Past bookings hold their own copy of the name and price. */
    async archiveItem(actor: UserDoc, restaurantId: ObjectId, itemId: ObjectId) {
      const item = await menuItems.findOneAndUpdate(
        { _id: itemId, restaurantId, archived: false },
        { $set: { archived: true, updatedAt: new Date() } },
      );
      if (!item) throw notFound('That dish');
      await recordActivity(database, { actor, restaurantId, action: 'menu.remove', detail: item.name });
    },

    /* ---------- Administration ---------- */

    async overview(): Promise<AdminOverview> {
      const [pending, live, hidden, activeBookings, guests] = await Promise.all([
        restaurants.countDocuments({ status: 'pending' }),
        restaurants.countDocuments({ status: 'approved', visible: true }),
        restaurants.countDocuments({ status: 'approved', visible: false }),
        bookings.countDocuments({ status: { $in: [...ACTIVE_STATUSES] } }),
        users.countDocuments({ role: 'customer' }),
      ]);
      return { pending, live, hidden, activeBookings, guests };
    },
    async list(status: RestaurantStatus | undefined, page: number) {
      const filter: Filter<RestaurantDoc> = status ? { status } : {};
      const [docs, total] = await Promise.all([
        restaurants
          .find(filter)
          .sort(status === 'pending' ? { updatedAt: 1 } : { name: 1, _id: 1 })
          .skip((page - 1) * ADMIN_PAGE)
          .limit(ADMIN_PAGE)
          .toArray(),
        restaurants.countDocuments(filter),
      ]);
      const owners = await users.find({ restaurantIds: { $in: docs.map((d) => d._id) } }).toArray();
      const data = docs.map((doc) => ({
        ...toManaged(doc),
        people: owners.filter((u) => u.restaurantIds.some((id) => id.equals(doc._id))).map(toPerson),
      }));
      return { data, meta: { page, pageSize: ADMIN_PAGE, total } satisfies PageMeta };
    },
    async adminUpdate(actor: UserDoc, restaurantId: ObjectId, { suspended, ...patch }: AdminRestaurantPatch) {
      const doc = await find(restaurantId);
      if (suspended === undefined) return save(actor, doc, patch, 'restaurant.update');
      const from = suspended ? 'approved' : 'suspended';
      if (doc.status !== from)
        throw conflict('CONFLICT', suspended ? 'Only a live restaurant can be suspended.' : 'This restaurant is not suspended.');
      const status = suspended ? 'suspended' : 'approved';
      return save(actor, doc, { ...patch, status }, suspended ? 'restaurant.suspend' : 'restaurant.restore');
    },
    async addPerson(actor: UserDoc, restaurantId: ObjectId, email: string) {
      const restaurant = await find(restaurantId);
      const target = await users.findOne({ email });
      if (!target) throw new AppError(404, 'NOT_FOUND', 'Nobody has registered with that email yet.', { email: 'No account found' });
      if (target.role === 'admin') throw conflict('CONFLICT', 'Admins already have access to every restaurant.');
      await users.updateOne(
        { _id: target._id, role: { $ne: 'admin' } },
        { $set: { role: 'restaurant', updatedAt: new Date() }, $addToSet: { restaurantIds: restaurantId } },
      );
      await recordActivity(database, { actor, restaurantId, action: 'people.add', detail: `${target.name} → ${restaurant.name}` });
      return toPerson(target);
    },
    /** Someone with no restaurant left becomes a customer again. */
    async removePerson(actor: UserDoc, restaurantId: ObjectId, userId: ObjectId) {
      const result = await users.findOneAndUpdate({ _id: userId, role: 'restaurant', restaurantIds: restaurantId }, [
        { $set: { restaurantIds: { $setDifference: ['$restaurantIds', [restaurantId]] }, updatedAt: '$$NOW' } },
        { $set: { role: { $cond: [{ $eq: [{ $size: '$restaurantIds' }, 0] }, 'customer', 'restaurant'] } } },
      ]);
      if (!result) throw notFound('That person');
      await recordActivity(database, { actor, restaurantId, action: 'people.remove', detail: result.name });
    },
    async accounts(page: number) {
      const [docs, total] = await Promise.all([
        users
          .find()
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * ADMIN_PAGE)
          .limit(ADMIN_PAGE)
          .toArray(),
        users.countDocuments(),
      ]);
      const data: Account[] = docs.map((u) => ({ ...toPerson(u), role: u.role, blocked: u.blocked, createdAt: u.createdAt.toISOString() }));
      return { data, meta: { page, pageSize: ADMIN_PAGE, total } satisfies PageMeta };
    },
    async setBlocked(actor: UserDoc, userId: ObjectId, blocked: boolean) {
      const target = await users.findOneAndUpdate({ _id: userId, role: { $ne: 'admin' } }, { $set: { blocked, updatedAt: new Date() } });
      if (!target) throw conflict('CONFLICT', 'Admin accounts cannot be blocked here.');
      if (blocked) await sessions.deleteMany({ userId });
      await recordActivity(database, { actor, action: blocked ? 'account.block' : 'account.unblock', detail: target.email });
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
export type RestaurantService = ReturnType<typeof createRestaurantService>;
