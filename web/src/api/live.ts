import type { LiveEvent, LiveFeed, Me } from '@pof/shared';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from '../lib/toast.ts';
import { isCode, request } from './client.ts';

const CHATTING = 2_500;
const WATCHING = 6_000;
const AWAY = 30_000;

/**
 * Asks for news while someone is signed in: often with a conversation on screen, seldom in a hidden tab.
 * Short questions rather than one open connection, because some hosts charge for every second a connection is open.
 */
export function useLive(me: Me | null | undefined) {
  const client = useQueryClient();
  const [id, role] = [me?.id, me?.role];
  useEffect(() => {
    if (!id) return;
    const refresh = (...keys: QueryKey[]) => keys.forEach((queryKey) => void client.invalidateQueries({ queryKey }));
    let [cursor, stopped, asking] = ['', false, false];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let known = new Set<string>();

    function hear(event: LiveEvent, announce: boolean) {
      if (event.kind === 'booking') {
        refresh(['bookings'], ['manage', event.restaurantId, 'bookings'], ['admin', 'bookings'], ['admin', 'overview']);
        if (event.what !== 'message') refresh(['slots']);
        const to = role === 'customer' ? `/bookings/${event.bookingId}` : `/manage/${event.restaurantId}/bookings`;
        // A message already on screen needs no announcement.
        const visible = event.what === 'message' && document.querySelector(`[data-chat="${event.bookingId}"]`);
        if (announce && event.title && !visible) toast(event.title, to);
      } else {
        refresh(['manage'], ['admin'], ['restaurants'], ['restaurant']);
        if (announce && event.title) toast(event.title, role === 'admin' ? '/admin/requests' : `/manage/${event.restaurantId}`);
      }
    }
    async function ask() {
      if (asking) return;
      asking = true;
      clearTimeout(timer);
      let wait = document.hidden ? AWAY : document.querySelector('[data-chat]') ? CHATTING : WATCHING;
      try {
        const { data } = await request<{ data: LiveFeed }>(`/live${cursor && `?after=${encodeURIComponent(cursor)}`}`);
        if (stopped) return;
        if (data.missed) refresh(['bookings'], ['manage'], ['admin']);
        // The first answer covers the moment this page was loading, which it may already show.
        for (const event of data.events) if (!known.has(event.id)) hear(event, cursor !== '');
        known = new Set(data.events.map((event) => event.id));
        cursor = data.cursor;
      } catch (error) {
        // The session ended, perhaps in another tab: asking who is signed in updates the whole page and ends this.
        if (isCode(error, 'NOT_SIGNED_IN')) refresh(['me']);
        // Offline or an outage: the pages say so themselves. The cursor stays, so nothing is skipped.
        wait = Math.max(wait, 10_000);
      } finally {
        asking = false;
        if (!stopped) timer = setTimeout(() => void ask(), wait);
      }
    }
    const back = () => {
      if (!document.hidden) void ask();
    };
    void ask();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [client, id, role]);
}
