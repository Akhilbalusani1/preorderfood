import type { LiveEvent, LiveFeed } from '@pof/shared';
import { ObjectId } from 'mongodb';
import type { Database, LiveEventDoc, UserDoc } from '../db/collections.ts';

export type Audience = { user: ObjectId } | { restaurant: ObjectId } | 'admins';
/** Keeps the process awake until the work is done. Hosts that pause a server after it answers need to be told. */
export type Background = (work: Promise<unknown>) => void;
export const noBackground: Background = () => {};

/** How long events are kept. A page that was away longer reloads everything instead. */
export const KEEP_EVENTS_SECONDS = 3600;
/** Each answer reaches back a little, so an event stored late or by a server with a slightly slow clock is not missed. */
const OVERLAP_MS = 3_000;

/**
 * Tells open pages that something changed. Events go through the database, so it does not matter
 * which copy of the server a guest and a restaurant are talking to.
 */
export function createLiveFeed({ liveEvents }: Pick<Database, 'liveEvents'>, background: Background = noBackground) {
  return {
    /** Never fails the request that caused it: pages also refresh on a slow timer. */
    publish(to: Audience, event: LiveEvent) {
      const doc: LiveEventDoc = {
        _id: new ObjectId(),
        at: new Date(),
        user: to !== 'admins' && 'user' in to ? to.user : null,
        restaurant: to !== 'admins' && 'restaurant' in to ? to.restaurant : null,
        admins: to === 'admins',
        event,
      };
      background(liveEvents.insertOne(doc).catch(() => {}));
    },

    async since(user: UserDoc, after: Date | undefined): Promise<LiveFeed> {
      const now = new Date();
      const from = after ?? now;
      const mine: object[] = [{ user: user._id }];
      if (user.role === 'admin') mine.push({ admins: true }, { restaurant: { $ne: null } });
      if (user.role === 'restaurant') mine.push({ restaurant: { $in: user.restaurantIds } });
      const docs = await liveEvents
        .find({ at: { $gte: new Date(from.getTime() - OVERLAP_MS) }, $or: mine })
        .sort({ at: 1 })
        .limit(200)
        .toArray();
      return {
        // Admins' screens refresh too, but a restaurant's own news is not announced to them.
        events: docs.map((d) => ({ ...d.event, id: d._id.toHexString(), title: user.role === 'admin' && !d.admins ? '' : d.event.title })),
        cursor: now.toISOString(),
        missed: docs.length === 200 || now.getTime() - from.getTime() > (KEEP_EVENTS_SECONDS - 60) * 1000,
      };
    },
  };
}
export type LiveFeedService = ReturnType<typeof createLiveFeed>;
