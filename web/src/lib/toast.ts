import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  text: string;
  to?: string;
}
const SHOWN_FOR = 6000;
let toasts: Toast[] = [];
let serial = 0;
const listeners = new Set<() => void>();
const update = (next: Toast[]) => {
  toasts = next;
  listeners.forEach((notify) => notify());
};

export const dismiss = (id: number) => update(toasts.filter((t) => t.id !== id));
export function toast(text: string, to?: string) {
  const id = (serial += 1);
  update([...toasts.slice(-2), { id, text, to }]);
  setTimeout(() => dismiss(id), SHOWN_FOR);
}
export const useToasts = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => toasts,
  );
