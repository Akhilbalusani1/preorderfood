import { MongoClient } from 'mongodb';
import type { Config } from '../config.ts';
import type {
  AuditDoc,
  BookingDoc,
  Database,
  EmailDoc,
  LiveEventDoc,
  MenuItemDoc,
  MessageDoc,
  PhotoDoc,
  RateLimitDoc,
  RestaurantDoc,
  SeatBlockDoc,
  SessionDoc,
  UserDoc,
} from './collections.ts';

/** onClient receives the client before it connects, for hosts that manage idle connections themselves. */
export async function connectDatabase(
  config: Pick<Config, 'MONGODB_URI' | 'MONGODB_DB'>,
  onClient: (client: MongoClient) => void = () => {},
): Promise<Database> {
  const client = new MongoClient(config.MONGODB_URI, {
    appName: 'preorderfood',
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 5_000,
    // Bound a stalled server and a drained pool. (The driver's own timeoutMS option is inert in v7.)
    socketTimeoutMS: 10_000,
    waitQueueTimeoutMS: 5_000,
    writeConcern: { w: 'majority' },
    ignoreUndefined: true,
  });
  onClient(client);
  try {
    await client.connect();
    await client.db(config.MONGODB_DB).command({ ping: 1 });
  } catch (error) {
    await client.close();
    throw error;
  }
  return collectionsOf(client, config.MONGODB_DB);
}

export function collectionsOf(client: MongoClient, name: string): Database {
  const db = client.db(name);
  return {
    client,
    db,
    users: db.collection<UserDoc>('users'),
    sessions: db.collection<SessionDoc>('sessions'),
    restaurants: db.collection<RestaurantDoc>('restaurants'),
    menuItems: db.collection<MenuItemDoc>('menu_items'),
    seatBlocks: db.collection<SeatBlockDoc>('seat_blocks'),
    bookings: db.collection<BookingDoc>('bookings'),
    messages: db.collection<MessageDoc>('messages'),
    photos: db.collection<PhotoDoc>('photos'),
    emails: db.collection<EmailDoc>('emails'),
    audit: db.collection<AuditDoc>('audit_events'),
    liveEvents: db.collection<LiveEventDoc>('live_events'),
    rateLimits: db.collection<RateLimitDoc>('rate_limits'),
  };
}
