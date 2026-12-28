import type { MenuItem } from '@pof/shared';
import { describe, expect, it } from 'vitest';
import { progressOf } from '../src/components/Convergence.tsx';
import { cartFor, countOf, EMPTY, parseCart, reconcile, subtotalOf, withQuantity, withVisit } from '../src/lib/cart.ts';
import { clock, dayOf, hoursText, partOf, rupees, safeNext, span, timeOf } from '../src/lib/format.ts';

const place = { id: 'a', slug: 'a', name: 'A' };
const start = cartFor(EMPTY, place);
const item = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({
  id,
  name: id,
  description: '',
  section: 's',
  price: 1000,
  diet: 'veg',
  photo: '',
  available: true,
  stock: null,
  ...extra,
});

describe('planned visit', () => {
  it('adds, updates, caps and removes dishes, keeping the table', () => {
    let cart = withVisit(start, { party: 4, arrivalAt: '2026-03-10T07:30:00.000Z' });
    cart = withQuantity(withQuantity(cart, item('x'), 2), item('y', { price: 500 }), 1);
    expect([countOf(cart), subtotalOf(cart)]).toEqual([3, 2500]);
    expect(withQuantity(cart, item('x'), 99).lines[0]!.quantity).toBe(20);
    expect(withQuantity(withQuantity(cart, item('x'), 0), item('y'), 0)).toEqual({ ...cart, lines: [] });
  });
  it('is for one restaurant at a time, and remembers the number of people', () => {
    const cart = withVisit(withQuantity(start, item('x'), 2), { party: 5, arrivalAt: '2026-03-10T07:30:00.000Z' });
    expect(cartFor(cart, place)).toBe(cart);
    expect(cartFor(cart, { id: 'b', slug: 'b', name: 'B' })).toEqual({
      restaurant: { id: 'b', slug: 'b', name: 'B' },
      party: 5,
      arrivalAt: '',
      lines: [],
    });
  });
  it('follows menu changes', () => {
    const cart = withQuantity(withQuantity(start, item('x'), 5), item('gone'), 1);
    const next = reconcile(cart, [item('x', { price: 1200, stock: 2 }), item('gone', { available: false })]);
    expect(next.lines).toEqual([{ itemId: 'x', name: 'x', price: 1200, diet: 'veg', photo: '', quantity: 2 }]);
    expect(reconcile(cart, [item('x'), item('gone')])).toBe(cart);
  });
  it('survives a reload but not damaged storage', () => {
    const cart = withQuantity(start, item('x'), 2);
    expect(parseCart(JSON.stringify(cart))).toEqual(cart);
    const broken = [{ party: 0 }, { party: 2.5 }, { arrivalAt: 'soon' }, { lines: [{ ...cart.lines[0], quantity: -4 }] }, { restaurant: null }];
    for (const change of broken) expect(parseCart(JSON.stringify({ ...cart, ...change }))).toEqual(EMPTY);
    for (const raw of [null, '', '{', '{}']) expect(parseCart(raw)).toEqual(EMPTY);
  });
});

describe('the two journeys', () => {
  const visit = { createdAt: '2026-03-10T06:00:00Z', cookAt: '2026-03-10T06:30:00Z', arrivalAt: '2026-03-10T07:00:00Z' };
  const at = (status: 'confirmed' | 'preparing' | 'ready' | 'seated', time: string) => progressOf({ ...visit, status }, Date.parse(time));
  it('move the guest with the clock and the kitchen with what it reports', () => {
    expect(at('confirmed', '2026-03-10T06:45:00Z')).toEqual({ guest: 0.75, kitchen: 0, met: false });
    expect(at('preparing', '2026-03-10T06:45:00Z').kitchen).toBe(0.5);
    expect(at('ready', '2026-03-10T06:45:00Z').kitchen).toBe(0.9);
  });
  it('meet only when the guests are seated', () => {
    expect(at('ready', '2026-03-10T09:00:00Z')).toEqual({ guest: 0.9, kitchen: 0.9, met: false });
    expect(at('seated', '2026-03-10T07:00:00Z')).toEqual({ guest: 1, kitchen: 1, met: true });
  });
});

describe('formatting', () => {
  it('writes rupees', () => {
    expect([rupees(9500), rupees(23625), rupees(23650), rupees(12345600)]).toEqual(['₹95', '₹236.25', '₹236.50', '₹1,23,456']);
  });
  it('writes Indian times wherever the browser is', () => {
    expect(timeOf('2026-03-10T07:30:00Z')).toBe('1:00 pm');
    const now = new Date('2026-03-10T20:00:00Z');
    expect([dayOf('2026-03-11', now), dayOf('2026-03-12', now)]).toEqual(['Today', 'Tomorrow']);
  });
  it('writes hours', () => {
    expect([clock(690), hoursText({ open: 420, close: 1440 }), hoursText(null)]).toEqual(['11:30 am', '7 am to midnight', 'Closed']);
  });
  it('writes how long is left', () => {
    expect([-5, 35, 60, 80, 60 * 30, 60 * 72].map((m) => span(m * 60_000))).toEqual(['0 min', '35 min', '1 h', '1 h 20 min', '1 day', '3 days']);
  });
  it('sorts times by Indian time of day', () => {
    expect(['2026-03-10T06:29:00Z', '2026-03-10T06:30:00Z', '2026-03-10T11:30:00Z'].map(partOf)).toEqual(['Morning', 'Afternoon', 'Evening']);
  });
  it('only follows links inside the app', () => {
    expect(['/book', '//evil.example', '/\\evil.example', 'https://evil.example', null].map(safeNext)).toEqual(['/book', null, null, null, null]);
  });
});
