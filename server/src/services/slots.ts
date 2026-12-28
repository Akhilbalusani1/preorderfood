import { IST_OFFSET_MINUTES, SLOT_MINUTES } from '@pof/shared';
import type { RestaurantDoc } from '../db/collections.ts';

type Schedule = Pick<RestaurantDoc, 'hours' | 'leadMinutes' | 'daysAhead' | 'acceptingOrders' | 'active'>;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Calendar date in India for an instant, as YYYY-MM-DD. */
export const istDate = (at: Date) => new Date(at.getTime() + IST_OFFSET_MINUTES * MINUTE).toISOString().slice(0, 10);

/** The instant at which an Indian calendar date begins. */
export const startOfIstDate = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MINUTES * MINUTE);

export function pickupDates(schedule: Schedule, now: Date): string[] {
  return Array.from({ length: schedule.daysAhead + 1 }, (_, i) => istDate(new Date(now.getTime() + i * DAY)));
}

/** Every start time the kitchen offers on a date, ignoring how many places are taken. */
export function slotStarts(schedule: Schedule, date: string, now: Date): Date[] {
  if (!schedule.active || !schedule.acceptingOrders || !pickupDates(schedule, now).includes(date)) return [];
  const hours = schedule.hours[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (!hours) return [];
  const midnight = startOfIstDate(date).getTime();
  const earliest = now.getTime() + schedule.leadMinutes * MINUTE;
  const starts: Date[] = [];
  for (let minute = hours.open; minute + SLOT_MINUTES <= hours.close; minute += SLOT_MINUTES) {
    const at = midnight + minute * MINUTE;
    if (at >= earliest) starts.push(new Date(at));
  }
  return starts;
}

export const isOffered = (schedule: Schedule, startsAt: Date, now: Date) =>
  slotStarts(schedule, istDate(startsAt), now).some((start) => start.getTime() === startsAt.getTime());
