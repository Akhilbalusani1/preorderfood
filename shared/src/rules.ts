/** Business rules shared by the server (which enforces them) and the interface (which explains them). */

export const DEPOSIT_RATE_BPS = 3000;
export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;
export const MAX_PARTY = 20;
export const SLOT_MINUTES = 15;
/** How long a booking holds its seats. */
export const SEATING_MINUTES = 90;
/** The last arrival is this long before closing, so guests have time to eat. */
export const LAST_ARRIVAL_MINUTES = 60;
export const CANCEL_CUTOFF_MINUTES = 30;
/** Guest and restaurant can keep talking for a day after the visit, for example about something left behind. */
export const CHAT_OPEN_HOURS = 24;
/** India has a single time zone without daylight saving, so a fixed offset is exact. */
export const IST_OFFSET_MINUTES = 330;

export const BOOKING_STATUSES = ['requested', 'confirmed', 'preparing', 'ready', 'seated', 'completed', 'declined', 'cancelled', 'no_show'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ACTIVE_STATUSES: readonly BookingStatus[] = ['requested', 'confirmed', 'preparing', 'ready', 'seated'];
/** Before the guests sit down, the arrival time can still move. */
export const MOVABLE_STATUSES: readonly BookingStatus[] = ['requested', 'confirmed', 'preparing', 'ready'];

const RESTAURANT_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  requested: ['confirmed', 'declined'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['seated', 'no_show', 'cancelled'],
  seated: ['completed'],
  completed: [],
  declined: [],
  cancelled: [],
  no_show: [],
};

export const restaurantTransitions = (from: BookingStatus) => RESTAURANT_TRANSITIONS[from];
export const canRestaurantMove = (from: BookingStatus, to: BookingStatus) => RESTAURANT_TRANSITIONS[from].includes(to);
export const isActive = (status: BookingStatus) => ACTIVE_STATUSES.includes(status);

export function guestCanCancel(status: BookingStatus, arrivalAt: Date, now: Date): boolean {
  if (status !== 'requested' && status !== 'confirmed') return false;
  return arrivalAt.getTime() - now.getTime() >= CANCEL_CUTOFF_MINUTES * 60_000;
}
export const chatIsOpen = (status: BookingStatus, arrivalAt: Date, now: Date) =>
  isActive(status) || now.getTime() < arrivalAt.getTime() + CHAT_OPEN_HOURS * 3_600_000;

export const RESTAURANT_STATUSES = ['pending', 'approved', 'declined', 'suspended'] as const;
export type RestaurantStatus = (typeof RESTAURANT_STATUSES)[number];

export interface Bill {
  subtotal: number;
  taxRateBps: number;
  tax: number;
  total: number;
  deposit: number;
  balance: number;
}

const portion = (paise: number, bps: number) => Math.round((paise * bps) / 10_000);

export const depositFor = (total: number) => portion(total, DEPOSIT_RATE_BPS);

/** All amounts are integers in paise. */
export function calculateBill(lines: readonly { unitPrice: number; quantity: number }[], taxRateBps: number): Bill {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const tax = portion(subtotal, taxRateBps);
  const total = subtotal + tax;
  const deposit = depositFor(total);
  return { subtotal, taxRateBps, tax, total, deposit, balance: total - deposit };
}
