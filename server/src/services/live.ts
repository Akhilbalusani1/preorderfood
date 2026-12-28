import type { LiveEvent } from '@pof/shared';
import type { ObjectId } from 'mongodb';
import type { UserDoc } from '../db/collections.ts';

interface Listener {
  user: UserDoc;
  send: (event: LiveEvent) => void;
  close: () => void;
}
export type Audience = { user: ObjectId } | { restaurant: ObjectId } | 'admins';

/**
 * Tells open browsers that something changed. Listeners live in this process, so several
 * server instances would need a shared channel; browsers also refresh on a timer as a fallback.
 */
export function createLiveHub() {
  const listeners = new Set<Listener>();
  const hears = (user: UserDoc, to: Audience) => {
    if (to === 'admins') return user.role === 'admin';
    if ('user' in to) return user._id.equals(to.user);
    return user.role === 'admin' || (user.role === 'restaurant' && user.restaurantIds.some((id) => id.equals(to.restaurant)));
  };
  return {
    add(listener: Listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    countFor: (userId: ObjectId) => [...listeners].filter((l) => l.user._id.equals(userId)).length,
    publish(to: Audience, event: LiveEvent) {
      for (const listener of listeners) {
        if (!hears(listener.user, to)) continue;
        // Admins' screens refresh too, but a restaurant's own news is not addressed to them.
        const quiet = listener.user.role === 'admin' && to !== 'admins';
        listener.send(quiet ? { ...event, title: '' } : event);
      }
    },
    closeAll() {
      for (const listener of listeners) listener.close();
      listeners.clear();
    },
  };
}
export type LiveHub = ReturnType<typeof createLiveHub>;
