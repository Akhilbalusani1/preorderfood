import type { MenuItem } from '@pof/shared';
import { describe, expect, it } from 'vitest';
import { countOf, EMPTY, parseCart, reconcile, subtotalOf, withQuantity } from '../src/lib/cart.ts';
import { clock, dayOf, hoursText, rupees, safeNext, timeOf } from '../src/lib/format.ts';

const kitchen = { id: 'a', slug: 'a', name: 'A' };
const item = (id: string, extra: Partial<MenuItem> = {}): MenuItem => ({
  id,
  name: id,
  description: '',
  section: 's',
  price: 1000,
  diet: 'veg',
  available: true,
  stock: null,
  ...extra,
});

describe('ticket', () => {
  it('adds, updates, caps and removes', () => {
    let cart = withQuantity(EMPTY, kitchen, item('x'), 2);
    cart = withQuantity(cart, kitchen, item('y', { price: 500 }), 1);
    expect([countOf(cart), subtotalOf(cart)]).toEqual([3, 2500]);
    expect(withQuantity(cart, kitchen, item('x'), 99).lines[0]!.quantity).toBe(20);
    expect(withQuantity(withQuantity(cart, kitchen, item('x'), 0), kitchen, item('y'), 0)).toEqual(EMPTY);
  });
  it('holds one kitchen at a time', () => {
    const cart = withQuantity(withQuantity(EMPTY, kitchen, item('x'), 2), { id: 'b', slug: 'b', name: 'B' }, item('z'), 1);
    expect([cart.restaurant!.id, cart.lines.map((l) => l.itemId)]).toEqual(['b', ['z']]);
  });
  it('follows menu changes', () => {
    const cart = withQuantity(withQuantity(EMPTY, kitchen, item('x'), 5), kitchen, item('gone'), 1);
    const next = reconcile(cart, [item('x', { price: 1200, stock: 2 }), item('gone', { available: false })]);
    expect(next.lines).toEqual([{ itemId: 'x', name: 'x', price: 1200, diet: 'veg', quantity: 2 }]);
    expect(reconcile(cart, [item('x'), item('gone')])).toBe(cart);
  });
  it('ignores damaged storage', () => {
    for (const raw of [null, '', '{', '{}', '{"restaurant":{"id":"a","slug":"a"},"lines":[{"itemId":"x","name":"x","price":1,"quantity":-4}]}'])
      expect(parseCart(raw)).toEqual(EMPTY);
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
  it('only follows links inside the app', () => {
    expect(['/checkout', '//evil.example', '/\\evil.example', 'https://evil.example', null].map(safeNext)).toEqual([
      '/checkout',
      null,
      null,
      null,
      null,
    ]);
  });
});
