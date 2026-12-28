import type { ClientSession } from 'mongodb';
import { ObjectId } from 'mongodb';
import type { Database, UserDoc } from '../db/collections.ts';

export async function recordActivity(
  { audit }: Database,
  entry: { actor: Pick<UserDoc, '_id' | 'name'>; restaurantId?: ObjectId; action: string; detail: string },
  session?: ClientSession,
) {
  await audit.insertOne(
    {
      _id: new ObjectId(),
      at: new Date(),
      actorId: entry.actor._id,
      actor: entry.actor.name,
      restaurantId: entry.restaurantId ?? null,
      action: entry.action,
      detail: entry.detail,
    },
    { session },
  );
}
