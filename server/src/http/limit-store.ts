import { createHash } from 'node:crypto';
import type { Options, Store } from 'express-rate-limit';
import type { Database } from '../db/collections.ts';
import type { Background } from '../services/live.ts';

/** Counts attempts in the database, so a limit holds across restarts and across copies of the server. */
export function mongoLimitStore({ rateLimits }: Pick<Database, 'rateLimits'>, name: string, background: Background): Store {
  let windowMs = 60_000;
  // Keys hold network addresses and emails, so only a fingerprint is stored.
  const idOf = (key: string) => `${name}:${createHash('sha256').update(key).digest('base64url')}`;
  return {
    localKeys: false,
    init(options: Options) {
      windowMs = options.windowMs;
    },
    async increment(key) {
      const running = { $gt: ['$resetAt', '$$NOW'] };
      const count = () =>
        rateLimits.findOneAndUpdate(
          { _id: idOf(key) },
          [
            {
              $set: {
                hits: { $cond: [running, { $add: ['$hits', 1] }, 1] },
                resetAt: { $cond: [running, '$resetAt', { $add: ['$$NOW', windowMs] }] },
              },
            },
          ],
          { upsert: true, returnDocument: 'after' },
        );
      const doc = await count().catch((error: { code?: number }) => {
        // Two first attempts at the same instant: the second one now finds the record.
        if (error.code === 11000) return count();
        throw error;
      });
      return { totalHits: doc!.hits, resetTime: doc!.resetAt };
    },
    decrement(key) {
      const work = rateLimits.updateOne({ _id: idOf(key), hits: { $gt: 0 } }, { $inc: { hits: -1 } }).then(
        () => {},
        () => {},
      );
      background(work);
      return work;
    },
    async resetKey(key) {
      await rateLimits.deleteOne({ _id: idOf(key) });
    },
  };
}
