import type { Bill, OrderStatus } from './rules.ts';

export type Role = 'customer' | 'staff' | 'admin';
export type Diet = 'veg' | 'egg' | 'nonveg';
export type DayHours = { open: number; close: number } | null;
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
  acceptingOrders: boolean;
  nextPickupAt: string | null;
}
export interface MenuItem {
  id: string;
  name: string;
  description: string;
  section: string;
  price: number;
  diet: Diet;
  available: boolean;
  stock: number | null;
}
export interface RestaurantDetail extends RestaurantSummary {
  address: string;
  phone: string;
  hours: DayHours[];
  leadMinutes: number;
  taxRateBps: number;
  pickupDates: string[];
  menu: MenuItem[];
}
export interface Slot {
  startsAt: string;
  full: boolean;
}

export interface OrderLine {
  itemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}
export interface Quote {
  lines: OrderLine[];
  bill: Bill;
}
export interface OrderEvent {
  status: OrderStatus;
  at: string;
  by: 'customer' | 'kitchen';
  reason?: string;
}
export interface Order {
  id: string;
  number: string;
  status: OrderStatus;
  pickupAt: string;
  createdAt: string;
  note: string;
  restaurant: { id: string; slug: string; name: string; address: string; phone: string };
  lines: OrderLine[];
  bill: Bill;
  depositStatus: DepositStatus;
  history: OrderEvent[];
  canCancel: boolean;
}
export interface StaffOrder extends Omit<Order, 'canCancel'> {
  customer: { name: string; phone: string };
}

export interface StaffRestaurant {
  id: string;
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
}
export interface StaffMember {
  id: string;
  name: string;
  email: string;
}
export interface ActivityEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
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
  | 'FORBIDDEN'
  | 'BAD_ORIGIN'
  | 'NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'SLUG_TAKEN'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'INTERNAL'
  | 'CONFLICT'
  | 'KITCHEN_CLOSED'
  | 'ITEM_UNAVAILABLE'
  | 'SLOT_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'KEY_REUSED'
  | 'INVALID_TRANSITION'
  | 'CANCEL_CLOSED';
export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; fields?: Record<string, string>; requestId: string };
}
