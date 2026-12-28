import type { ClientSession, MongoClient } from 'mongodb';
import { AppError } from '../errors.ts';

const DEADLINE_MS = 10_000;

/** The driver retries conflicting transactions for up to two minutes; a waiting customer should hear sooner. */
export function inTransaction<T>(client: MongoClient, work: (session: ClientSession) => Promise<T>): Promise<T> {
  const deadline = Date.now() + DEADLINE_MS;
  return client.withSession((session) =>
    session.withTransaction(() => {
      if (Date.now() > deadline) throw new AppError(503, 'UNAVAILABLE', 'The kitchen is very busy right now. Try again in a moment.');
      return work(session);
    }),
  );
}
