import { MAX_LINES, MAX_PARTY, MAX_QUANTITY, type Diet, type MenuItem } from '@pof/shared';
import { useSyncExternalStore } from 'react';

export interface CartLine {
  itemId: string;
  name: string;
  price: number;
  diet: Diet;
  photo: string;
  quantity: number;
}
type Place = { id: string; slug: string; name: string };
/** One visit being planned: where, when, for how many, and what to eat. */
export interface Cart {
  restaurant: Place | null;
  party: number;
  /** Empty until a time is chosen. */
  arrivalAt: string;
  lines: CartLine[];
}

const KEY = 'pof.visit.v1';
export const EMPTY: Cart = { restaurant: null, party: 2, arrivalAt: '', lines: [] };

export const countOf = (cart: Cart) => cart.lines.reduce((sum, line) => sum + line.quantity, 0);
export const subtotalOf = (cart: Cart) => cart.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

/** The plan for this restaurant. Moving to another one keeps only the number of people. */
export const cartFor = (cart: Cart, { id, slug, name }: Place): Cart =>
  cart.restaurant?.id === id ? cart : { restaurant: { id, slug, name }, party: cart.party, arrivalAt: '', lines: [] };

export const withVisit = (cart: Cart, visit: Partial<Pick<Cart, 'party' | 'arrivalAt'>>): Cart => ({ ...cart, ...visit });

export function withQuantity(cart: Cart, item: Pick<MenuItem, 'id' | 'name' | 'price' | 'diet' | 'photo'>, quantity: number): Cart {
  const wanted = Math.min(Math.max(Math.trunc(quantity), 0), MAX_QUANTITY);
  const line: CartLine = { itemId: item.id, name: item.name, price: item.price, diet: item.diet, photo: item.photo, quantity: wanted };
  const exists = cart.lines.some((l) => l.itemId === item.id);
  if (!exists && cart.lines.length >= MAX_LINES) return cart;
  const lines = (exists ? cart.lines.map((l) => (l.itemId === item.id ? line : l)) : [...cart.lines, line]).filter((l) => l.quantity > 0);
  return { ...cart, lines };
}

/** Brings stored names and prices up to date and drops anything no longer on sale. */
export function reconcile(cart: Cart, menu: MenuItem[]): Cart {
  const byId = new Map(menu.map((item) => [item.id, item]));
  const lines = cart.lines.flatMap((line) => {
    const item = byId.get(line.itemId);
    if (!item?.available || item.stock === 0) return [];
    const { name, price, photo } = item;
    return [{ ...line, name, price, photo, quantity: item.stock === null ? line.quantity : Math.min(line.quantity, item.stock) }];
  });
  return JSON.stringify(lines) === JSON.stringify(cart.lines) ? cart : { ...cart, lines };
}

export function parseCart(raw: string | null): Cart {
  try {
    const value = JSON.parse(raw ?? '') as Cart;
    const valid =
      typeof value.restaurant?.id === 'string' &&
      typeof value.restaurant.slug === 'string' &&
      typeof value.restaurant.name === 'string' &&
      Number.isInteger(value.party) &&
      value.party >= 1 &&
      value.party <= MAX_PARTY &&
      typeof value.arrivalAt === 'string' &&
      (value.arrivalAt === '' || !Number.isNaN(Date.parse(value.arrivalAt))) &&
      Array.isArray(value.lines) &&
      value.lines.every(
        (l) =>
          typeof l.itemId === 'string' &&
          typeof l.name === 'string' &&
          typeof l.photo === 'string' &&
          Number.isInteger(l.price) &&
          Number.isInteger(l.quantity) &&
          l.quantity > 0 &&
          l.quantity <= MAX_QUANTITY,
      );
    return valid ? value : EMPTY;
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
    if (next.restaurant) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be full or blocked; the plan still works until the page is closed.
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
