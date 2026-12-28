import type { ClientSession, ObjectId } from 'mongodb';
import type { Database, RestaurantDoc } from '../db/collections.ts';
import { conflict } from '../errors.ts';
import { blocksFrom } from './slots.ts';

export const blockId = (restaurantId: ObjectId, at: Date) => `${restaurantId.toHexString()}:${at.toISOString()}`;

/** Seats are counted per quarter-hour, and a booking holds its seats in every quarter-hour of the visit. */
export function createSeatBook({ seatBlocks }: Database) {
  return {
    /** Seats already taken, by block id, from now on. One query for any number of restaurants. */
    async takenFrom(restaurantIds: ObjectId[], from: Date) {
      const blocks = await seatBlocks
        .find({ startsAt: { $gte: from }, restaurantId: { $in: restaurantIds } }, { projection: { taken: 1 } })
        .toArray();
      return new Map(blocks.map((block) => [block._id, block.taken]));
    },

    /** Run before the transaction so that, inside it, a missed update can only mean "not enough seats". */
    async prepare(restaurantId: ObjectId, arrivalAt: Date) {
      await seatBlocks
        .bulkWrite(
          blocksFrom(arrivalAt).map((startsAt) => ({
            updateOne: {
              filter: { _id: blockId(restaurantId, startsAt) },
              update: { $setOnInsert: { restaurantId, startsAt, taken: 0 } },
              upsert: true,
            },
          })),
          { ordered: false },
        )
        .catch((error: { code?: number }) => {
          // Two requests may create the same block at once; either copy will do.
          if (error.code !== 11000) throw error;
        });
    },

    async take(restaurant: Pick<RestaurantDoc, '_id' | 'seats'>, arrivalAt: Date, party: number, session: ClientSession) {
      for (const at of blocksFrom(arrivalAt)) {
        const result = await seatBlocks.updateOne(
          { _id: blockId(restaurant._id, at), taken: { $lte: restaurant.seats - party } },
          { $inc: { taken: party } },
          { session },
        );
        if (result.matchedCount === 0)
          throw conflict('SLOT_UNAVAILABLE', `There are not enough free seats for ${party} at that time. Choose another.`);
      }
    },

    async release(restaurantId: ObjectId, arrivalAt: Date, party: number, session: ClientSession) {
      for (const at of blocksFrom(arrivalAt)) {
        await seatBlocks.updateOne({ _id: blockId(restaurantId, at), taken: { $gte: party } }, { $inc: { taken: -party } }, { session });
      }
    },
  };
}

export const hasRoom = (taken: Map<string, number>, restaurant: Pick<RestaurantDoc, '_id' | 'seats'>, arrivalAt: Date, party: number) =>
  blocksFrom(arrivalAt).every((at) => (taken.get(blockId(restaurant._id, at)) ?? 0) + party <= restaurant.seats);
