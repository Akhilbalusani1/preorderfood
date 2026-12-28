import {
  calculateBill,
  canStaffMove,
  customerCanCancel,
  ORDER_STATUSES,
  phoneSchema,
  placeOrderSchema,
  registerSchema,
  staffTransitions,
} from '@pof/shared';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { isOffered, pickupDates, slotStarts } from '../src/services/slots.ts';
import { istTime, NOON } from './helpers.ts';

describe('bill', () => {
  it('adds tax and splits the deposit without losing a paisa', () => {
    const bill = calculateBill(
      [
        { unitPrice: 9_500, quantity: 2 },
        { unitPrice: 3_500, quantity: 1 },
      ],
      500,
    );
    expect(bill).toEqual({ subtotal: 22_500, taxRateBps: 500, tax: 1_125, total: 23_625, deposit: 7_088, balance: 16_537 });
  });
  it('always balances', () => {
    for (let price = 100; price < 3_000; price += 37) {
      const bill = calculateBill([{ unitPrice: price, quantity: 3 }], 500);
      expect(bill.deposit + bill.balance).toBe(bill.total);
      expect(Object.values(bill).every(Number.isInteger)).toBe(true);
    }
  });
});

describe('order states', () => {
  it('follows the kitchen path in order and never skips', () => {
    expect(canStaffMove('placed', 'accepted')).toBe(true);
    expect(canStaffMove('placed', 'ready')).toBe(false);
    expect(canStaffMove('ready', 'preparing')).toBe(false);
  });
  it('has four final states', () => {
    expect(ORDER_STATUSES.filter((s) => staffTransitions(s).length === 0)).toEqual(['collected', 'declined', 'cancelled', 'no_show']);
  });
  it('lets customers cancel until exactly 30 minutes before pickup', () => {
    const at = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);
    expect(customerCanCancel('accepted', at(30), NOON)).toBe(true);
    expect(customerCanCancel('accepted', at(29), NOON)).toBe(false);
    expect(customerCanCancel('preparing', at(120), NOON)).toBe(false);
  });
});

describe('pickup slots', () => {
  const open = {
    active: true,
    acceptingOrders: true,
    leadMinutes: 30,
    daysAhead: 2,
    hours: Array.from({ length: 7 }, () => ({ open: 660, close: 1320 })),
  };
  it('starts after the lead time and ends one slot before closing', () => {
    const starts = slotStarts(open, '2026-03-10', NOON).map((d) => d.toISOString());
    expect(starts[0]).toBe(istTime('12:30'));
    expect(starts.at(-1)).toBe(istTime('21:45'));
  });
  it('uses the Indian calendar day, not the UTC one', () => {
    const lateEvening = new Date('2026-03-10T20:00:00Z'); // 01:30 on the 11th in India
    expect(pickupDates(open, lateEvening)).toEqual(['2026-03-11', '2026-03-12', '2026-03-13']);
  });
  it('offers nothing when closed that day, paused, inactive or out of range', () => {
    expect(slotStarts({ ...open, hours: open.hours.map((d, i) => (i === 2 ? null : d)) }, '2026-03-10', NOON)).toEqual([]);
    expect(slotStarts({ ...open, acceptingOrders: false }, '2026-03-10', NOON)).toEqual([]);
    expect(slotStarts({ ...open, active: false }, '2026-03-10', NOON)).toEqual([]);
    expect(slotStarts(open, '2026-03-13', NOON)).toEqual([]);
  });
  it('rejects times that are not slot boundaries', () => {
    expect(isOffered(open, new Date(istTime('13:00')), NOON)).toBe(true);
    expect(isOffered(open, new Date(istTime('13:05')), NOON)).toBe(false);
  });
});

describe('input rules', () => {
  it('normalises Indian mobile numbers', () => {
    expect(phoneSchema.parse('98765 43210')).toBe('+919876543210');
    expect(phoneSchema.safeParse('12345').success).toBe(false);
  });
  it('refuses unknown fields such as role', () => {
    const person = { name: 'Asha', email: 'a@example.com', phone: '9876543210', password: 'long enough pw' };
    expect(registerSchema.safeParse(person).success).toBe(true);
    expect(registerSchema.safeParse({ ...person, role: 'admin' }).success).toBe(false);
  });
  it('refuses zero, negative, fractional and excessive quantities', () => {
    const body = (quantity: number) => ({
      restaurantId: 'a'.repeat(24),
      pickupAt: istTime('13:00'),
      expectedTotal: 0,
      lines: [{ itemId: 'b'.repeat(24), quantity }],
    });
    expect(placeOrderSchema.safeParse(body(1)).success).toBe(true);
    for (const quantity of [0, -5, 1.5, 21]) expect(placeOrderSchema.safeParse(body(quantity)).success).toBe(false);
  });
});

describe('configuration', () => {
  const env = { APP_ORIGINS: 'https://a.example', MONGODB_URI: 'mongodb://user:hunter2@db/x', MONGODB_DB: 'x' };
  it('names what is wrong without printing values', () => {
    expect(() => loadConfig({ ...env, MONGODB_URI: 'postgres://user:hunter2@db' })).toThrow(/MONGODB_URI/);
    try {
      loadConfig({ ...env, MONGODB_URI: 'postgres://user:hunter2@db' });
    } catch (e) {
      expect(String(e)).not.toContain('hunter2');
    }
  });
  it('requires https origins in production', () => {
    expect(() => loadConfig({ ...env, NODE_ENV: 'production', APP_ORIGINS: 'http://a.example' })).toThrow(/https/);
    expect(loadConfig({ ...env, NODE_ENV: 'production' }).APP_ORIGINS).toEqual(['https://a.example']);
  });
});
