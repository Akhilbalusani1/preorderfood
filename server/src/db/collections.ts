import type { Bill, BookingStatus, DayHours, DepositStatus, Diet, Holiday, LiveEvent, RestaurantStatus, Role } from '@pof/shared';
import type { Binary, Collection, Db, MongoClient, ObjectId } from 'mongodb';

export interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: Role;
  restaurantIds: ObjectId[];
  blocked: boolean;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}
/** `_id` is the SHA-256 of the cookie token, so a database leak does not leak usable sessions. */
export interface SessionDoc {
  _id: string;
  userId: ObjectId;
  createdAt: Date;
  expiresAt: Date;
}
export interface RestaurantDoc {
  _id: ObjectId;
  slug: string;
  name: string;
  cuisine: string;
  area: string;
  address: string;
  phone: string;
  description: string;
  photo: string;
  licence: string;
  taxRateBps: number;
  /** Decided by an admin. */
  status: RestaurantStatus;
  reviewNote: string;
  /** Decided by the owner. Customers see a restaurant only when it is approved and visible. */
  visible: boolean;
  hours: DayHours[];
  holidays: Holiday[];
  prepMinutes: number;
  daysAhead: number;
  seats: number;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export interface MenuItemDoc {
  _id: ObjectId;
  restaurantId: ObjectId;
  name: string;
  description: string;
  section: string;
  price: number;
  diet: Diet;
  photo: string;
  available: boolean;
  stock: number | null;
  archived: boolean;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}
/** Seats held during one quarter-hour. `_id` is `<restaurantId>:<ISO start>`. */
export interface SeatBlockDoc {
  _id: string;
  restaurantId: ObjectId;
  startsAt: Date;
  taken: number;
}
export interface BookingLineDoc {
  itemId: ObjectId;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  stockTaken: boolean;
}
export interface BookingDoc {
  _id: ObjectId;
  number: string;
  guestId: ObjectId;
  guest: { name: string; phone: string };
  restaurantId: ObjectId;
  restaurant: { slug: string; name: string; address: string; phone: string; photo: string };
  party: number;
  arrivalAt: Date;
  prepMinutes: number;
  requestedArrivalAt: Date | null;
  lines: BookingLineDoc[];
  bill: Bill;
  depositStatus: DepositStatus;
  depositReference: string;
  note: string;
  status: BookingStatus;
  history: { status: BookingStatus; at: Date; by: 'guest' | 'restaurant'; reason?: string }[];
  /** Messages each side has not opened yet. */
  unread: { guest: number; restaurant: number };
  idempotencyKey: string;
  requestHash: string;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export interface MessageDoc {
  _id: ObjectId;
  bookingId: ObjectId;
  at: Date;
  from: 'guest' | 'restaurant' | 'system';
  author: string;
  text: string;
}
export interface PhotoDoc {
  _id: ObjectId;
  restaurantId: ObjectId;
  type: string;
  data: Binary;
  createdAt: Date;
}
/** Every email is stored before it is sent, so none is lost and the demo can show them. */
export interface EmailDoc {
  _id: ObjectId;
  at: Date;
  to: string;
  subject: string;
  body: string;
  state: 'sent' | 'kept' | 'failed' | 'sending';
}
export interface AuditDoc {
  _id: ObjectId;
  at: Date;
  actorId: ObjectId;
  actor: string;
  restaurantId: ObjectId | null;
  action: string;
  detail: string;
}

/** Who should hear about a change. Removed after an hour. */
export interface LiveEventDoc {
  _id: ObjectId;
  at: Date;
  user: ObjectId | null;
  restaurant: ObjectId | null;
  admins: boolean;
  event: LiveEvent;
}
export interface RateLimitDoc {
  _id: string;
  hits: number;
  resetAt: Date;
}

export interface Database {
  client: MongoClient;
  db: Db;
  users: Collection<UserDoc>;
  sessions: Collection<SessionDoc>;
  restaurants: Collection<RestaurantDoc>;
  menuItems: Collection<MenuItemDoc>;
  seatBlocks: Collection<SeatBlockDoc>;
  bookings: Collection<BookingDoc>;
  messages: Collection<MessageDoc>;
  photos: Collection<PhotoDoc>;
  emails: Collection<EmailDoc>;
  audit: Collection<AuditDoc>;
  liveEvents: Collection<LiveEventDoc>;
  rateLimits: Collection<RateLimitDoc>;
}
