import { MAX_LINES, MAX_QUANTITY, type Diet, type MenuItem } from '@pof/shared';
import { useSyncExternalStore } from 'react';

export interface CartLine {
  itemId: string;
  name: string;
  price: number;
  diet: Diet;
  quantity: number;
}
export interface Cart {
  restaurant: { id: string; slug: string; name: string } | null;
  lines: CartLine[];
}

const KEY = 'pof.ticket.v1';
export const EMPTY: Cart = { restaurant: null, lines: [] };

export const countOf = (cart: Cart) => cart.lines.reduce((sum, line) => sum + line.quantity, 0);
export const subtotalOf = (cart: Cart) => cart.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

/** Pure so the rules can be tested: one kitchen per ticket, bounded quantities, empty tickets forget their kitchen. */
export function withQuantity(
  cart: Cart,
  restaurant: NonNullable<Cart['restaurant']>,
  item: Pick<MenuItem, 'id' | 'name' | 'price' | 'diet'>,
  quantity: number,
): Cart {
  const base = cart.restaurant?.id === restaurant.id ? cart.lines : [];
  const wanted = Math.min(Math.max(Math.trunc(quantity), 0), MAX_QUANTITY);
  const line: CartLine = { itemId: item.id, name: item.name, price: item.price, diet: item.diet, quantity: wanted };
  const exists = base.some((l) => l.itemId === item.id);
  if (!exists && base.length >= MAX_LINES) return cart;
  const lines = (exists ? base.map((l) => (l.itemId === item.id ? line : l)) : [...base, line]).filter((l) => l.quantity > 0);
  return lines.length ? { restaurant: { id: restaurant.id, slug: restaurant.slug, name: restaurant.name }, lines } : EMPTY;
}

/** Brings stored names and prices up to date and drops anything no longer on sale. */
export function reconcile(cart: Cart, menu: MenuItem[]): Cart {
  const byId = new Map(menu.map((item) => [item.id, item]));
  const lines = cart.lines.flatMap((line) => {
    const item = byId.get(line.itemId);
    if (!item?.available || item.stock === 0) return [];
    return [{ ...line, name: item.name, price: item.price, quantity: item.stock === null ? line.quantity : Math.min(line.quantity, item.stock) }];
  });
  if (JSON.stringify(lines) === JSON.stringify(cart.lines)) return cart;
  return lines.length ? { ...cart, lines } : EMPTY;
}

export function parseCart(raw: string | null): Cart {
  try {
    const value = JSON.parse(raw ?? '') as Cart;
    const valid =
      typeof value.restaurant?.id === 'string' &&
      typeof value.restaurant.slug === 'string' &&
      Array.isArray(value.lines) &&
      value.lines.every(
        (l) =>
          typeof l.itemId === 'string' &&
          typeof l.name === 'string' &&
          Number.isInteger(l.price) &&
          Number.isInteger(l.quantity) &&
          l.quantity > 0 &&
          l.quantity <= MAX_QUANTITY,
      );
    return valid && value.lines.length > 0 ? value : EMPTY;
  } catch {
    return EMPTY;
  }
}

let current: Cart | undefined;
const listeners = new Set<() => void>();
const read = () => (current ??= parseCart(localStorage.getItem(KEY)));

export function setCart(next: Cart) {
  current = next;
  try {
    if (next.lines.length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be full or blocked; the ticket still works until the page is closed.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    current = undefined;
    notify();
  };
  listeners.add(notify);
  window.addEventListener('storage', fromOtherTab);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', fromOtherTab);
  };
}
export const useCart = () => useSyncExternalStore(subscribe, read);
