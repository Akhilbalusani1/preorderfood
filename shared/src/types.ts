import type { Bill, BookingStatus, RestaurantStatus } from './rules.ts';

/** `restaurant` accounts run one or more restaurants. */
export type Role = 'customer' | 'restaurant' | 'admin';
export type Diet = 'veg' | 'egg' | 'nonveg';
export type DayHours = { open: number; close: number } | null;
export interface Holiday {
  date: string;
  reason: string;
}
/** The deposit is simulated in this demo; the names say so on purpose. */
export type DepositStatus = 'simulated_paid' | 'simulated_returned' | 'simulated_kept';

export interface Me {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
}

export interface RestaurantSummary {
  id: string;
  slug: string;
  name: string;
  cuisine: string;
  area: string;
  description: string;
  photo: string;
  /** The soonest a couple could sit down to a cooked meal. */
  nextArrivalAt: string | null;
}
export interface MenuItem {
  id: string;
  name: string;
  description: string;
  section: string;
  price: number;
  diet: Diet;
  photo: string;
  available: boolean;
  stock: number | null;
}
export interface RestaurantDetail extends RestaurantSummary {
  address: string;
  phone: string;
  hours: DayHours[];
  prepMinutes: number;
  taxRateBps: number;
  arrivalDates: string[];
  holidays: Holiday[];
  menu: MenuItem[];
}
export interface Slot {
  startsAt: string;
  /** Not enough free seats for this party. */
  full: boolean;
}

export interface BookingLine {
  itemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}
export interface Quote {
  lines: BookingLine[];
  bill: Bill;
}
export interface BookingEvent {
  status: BookingStatus;
  at: string;
  by: 'guest' | 'restaurant';
  reason?: string;
}
interface BookingBase {
  id: string;
  number: string;
  status: BookingStatus;
  party: number;
  arrivalAt: string;
  /** When the kitchen has to start for the food to be ready on arrival. */
  cookAt: string;
  /** A new arrival time the guest has asked for and the restaurant has not answered. */
  requestedArrivalAt: string | null;
  createdAt: string;
  note: string;
  restaurant: { id: string; slug: string; name: string; address: string; phone: string; photo: string };
  lines: BookingLine[];
  bill: Bill;
  depositStatus: DepositStatus;
  history: BookingEvent[];
  unread: number;
  canChat: boolean;
}
export interface Booking extends BookingBase {
  canCancel: boolean;
  canMove: boolean;
}
export interface RestaurantBooking extends BookingBase {
  guest: { name: string; phone: string };
}
export interface Message {
  id: string;
  at: string;
  /** `system` lines record events such as an agreed new time. */
  from: 'guest' | 'restaurant' | 'system';
  author: string;
  text: string;
}

export interface ManagedRestaurant {
  id: string;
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
  status: RestaurantStatus;
  reviewNote: string;
  visible: boolean;
  hours: DayHours[];
  holidays: Holiday[];
  prepMinutes: number;
  daysAhead: number;
  seats: number;
  isSample: boolean;
  createdAt: string;
}
export interface Person {
  id: string;
  name: string;
  email: string;
  phone: string;
}
export interface Account extends Person {
  role: Role;
  blocked: boolean;
  createdAt: string;
}
export interface AdminOverview {
  pending: number;
  live: number;
  hidden: number;
  activeBookings: number;
  guests: number;
}
export interface Email {
  id: string;
  at: string;
  to: string;
  subject: string;
  body: string;
  /** `kept`: no mail server is set up, or the address is a demo one, so it only appears here. */
  state: 'sent' | 'kept' | 'failed' | 'sending';
}
export interface ActivityEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

/** Sent to signed-in browsers. It says what to reload, never the content itself. */
export type LiveEvent =
  | { kind: 'booking'; bookingId: string; restaurantId: string; what: 'new' | 'status' | 'time' | 'message'; title: string }
  | { kind: 'restaurant'; restaurantId: string; title: string };
/** What happened since a page last asked. The last few events may repeat; their ids tell. */
export interface LiveFeed {
  events: (LiveEvent & { id: string })[];
  /** Sent back with the next question. */
  cursor: string;
  /** The page was away too long for a complete answer and should reload everything. */
  missed: boolean;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_FAILED'
  | 'NOT_SIGNED_IN'
  | 'INVALID_CREDENTIALS'
  | 'BLOCKED'
  | 'FORBIDDEN'
  | 'BAD_ORIGIN'
  | 'NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'INTERNAL'
  | 'CONFLICT'
  | 'ITEM_UNAVAILABLE'
  | 'SLOT_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'KEY_REUSED'
  | 'INVALID_TRANSITION'
  | 'CANCEL_CLOSED'
  | 'CHAT_CLOSED';
export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; fields?: Record<string, string>; requestId: string };
}
