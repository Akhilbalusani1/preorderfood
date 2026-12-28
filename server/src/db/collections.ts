import type { Bill, DayHours, DepositStatus, Diet, OrderStatus, Role } from '@pof/shared';
import type { Collection, Db, MongoClient, ObjectId } from 'mongodb';

export interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: Role;
  restaurantIds: ObjectId[];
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
  taxRateBps: number;
  active: boolean;
  acceptingOrders: boolean;
  hours: DayHours[];
  leadMinutes: number;
  daysAhead: number;
  slotCapacity: number;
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
  available: boolean;
  stock: number | null;
  archived: boolean;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}
/** `_id` is `<restaurantId>:<ISO start>`. */
export interface PickupSlotDoc {
  _id: string;
  restaurantId: ObjectId;
  startsAt: Date;
  booked: number;
}
export interface OrderLineDoc {
  itemId: ObjectId;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  stockTaken: boolean;
}
export interface OrderDoc {
  _id: ObjectId;
  number: string;
  customerId: ObjectId;
  customer: { name: string; phone: string };
  restaurantId: ObjectId;
  restaurant: { slug: string; name: string; address: string; phone: string };
  lines: OrderLineDoc[];
  bill: Bill;
  depositStatus: DepositStatus;
  depositReference: string;
  pickupAt: Date;
  note: string;
  status: OrderStatus;
  history: { status: OrderStatus; at: Date; by: 'customer' | 'kitchen'; reason?: string }[];
  idempotencyKey: string;
  requestHash: string;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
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

export interface Database {
  client: MongoClient;
  db: Db;
  users: Collection<UserDoc>;
  sessions: Collection<SessionDoc>;
  restaurants: Collection<RestaurantDoc>;
  menuItems: Collection<MenuItemDoc>;
  slots: Collection<PickupSlotDoc>;
  orders: Collection<OrderDoc>;
  audit: Collection<AuditDoc>;
}
