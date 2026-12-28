import type { LiveEvent, Me } from '@pof/shared';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from '../lib/toast.ts';

/** Listens for changes while someone is signed in. The browser reconnects by itself. */
export function useLive(me: Me | null | undefined) {
  const client = useQueryClient();
  const [id, role] = [me?.id, me?.role];
  useEffect(() => {
    if (!id) return;
    const refresh = (...keys: QueryKey[]) => keys.forEach((queryKey) => void client.invalidateQueries({ queryKey }));
    const source = new EventSource('/api/v1/live');
    let dropped = false;
    source.onopen = () => {
      // Anything may have happened while the connection was down.
      if (dropped) refresh(['bookings'], ['manage'], ['admin']);
      dropped = false;
    };
    source.onerror = () => {
      dropped = true;
    };
    source.onmessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as LiveEvent;
      if (event.kind === 'booking') {
        refresh(['bookings'], ['manage', event.restaurantId, 'bookings'], ['admin', 'bookings'], ['admin', 'overview']);
        if (event.what !== 'message') refresh(['slots']);
        const to = role === 'customer' ? `/bookings/${event.bookingId}` : `/manage/${event.restaurantId}/bookings`;
        // A message already on screen needs no announcement.
        const visible = event.what === 'message' && document.querySelector(`[data-chat="${event.bookingId}"]`);
        if (event.title && !visible) toast(event.title, to);
      } else {
        refresh(['manage'], ['admin'], ['restaurants'], ['restaurant']);
        if (event.title) toast(event.title, role === 'admin' ? '/admin/requests' : `/manage/${event.restaurantId}`);
      }
    };
    return () => source.close();
  }, [client, id, role]);
}
