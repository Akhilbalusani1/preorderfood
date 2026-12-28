/** Business rules shared by the server (which enforces them) and the interface (which explains them). */

export const DEPOSIT_RATE_BPS = 3000;
export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;
export const SLOT_MINUTES = 15;
export const CANCEL_CUTOFF_MINUTES = 30;
/** India has a single time zone without daylight saving, so a fixed offset is exact. */
export const IST_OFFSET_MINUTES = 330;

export const ORDER_STATUSES = ['placed', 'accepted', 'preparing', 'ready', 'collected', 'declined', 'cancelled', 'no_show'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACTIVE_STATUSES: readonly OrderStatus[] = ['placed', 'accepted', 'preparing', 'ready'];

const STAFF_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  placed: ['accepted', 'declined'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['collected', 'no_show', 'cancelled'],
  collected: [],
  declined: [],
  cancelled: [],
  no_show: [],
};

export const staffTransitions = (from: OrderStatus) => STAFF_TRANSITIONS[from];
export const canStaffMove = (from: OrderStatus, to: OrderStatus) => STAFF_TRANSITIONS[from].includes(to);
export const isActive = (status: OrderStatus) => ACTIVE_STATUSES.includes(status);

export function customerCanCancel(status: OrderStatus, pickupAt: Date, now: Date): boolean {
  if (status !== 'placed' && status !== 'accepted') return false;
  return pickupAt.getTime() - now.getTime() >= CANCEL_CUTOFF_MINUTES * 60_000;
}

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
