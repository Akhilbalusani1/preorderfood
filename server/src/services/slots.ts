import { IST_OFFSET_MINUTES, LAST_ARRIVAL_MINUTES, SEATING_MINUTES, SLOT_MINUTES } from '@pof/shared';
import type { RestaurantDoc } from '../db/collections.ts';

type Schedule = Pick<RestaurantDoc, 'hours' | 'holidays' | 'prepMinutes' | 'daysAhead' | 'status' | 'visible'>;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Calendar date in India for an instant, as YYYY-MM-DD. */
export const istDate = (at: Date) => new Date(at.getTime() + IST_OFFSET_MINUTES * MINUTE).toISOString().slice(0, 10);

/** The instant at which an Indian calendar date begins. */
export const startOfIstDate = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MINUTES * MINUTE);

const clockFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
/** For sentences written by the server, such as "Tue, 8:15 pm". */
export const istText = (at: Date) => clockFormat.format(at).replace(/\u202f/g, ' ');

/** Customers can find and book a restaurant only when an admin has approved it and its owner has it switched on. */
export const isOpenToGuests = (r: Pick<RestaurantDoc, 'status' | 'visible'>) => r.status === 'approved' && r.visible;

export function arrivalDates(schedule: Schedule, now: Date): string[] {
  return Array.from({ length: schedule.daysAhead + 1 }, (_, i) => istDate(new Date(now.getTime() + i * DAY)));
}

/**
 * Every arrival time offered on a date, ignoring how many seats are taken.
 * `earliest` is normally now plus cooking time; a guest running late has food under way already, so it is relaxed for them.
 */
export function arrivalTimes(schedule: Schedule, date: string, now: Date, earliest = now.getTime() + schedule.prepMinutes * MINUTE): Date[] {
  if (!isOpenToGuests(schedule) || !arrivalDates(schedule, now).includes(date)) return [];
  if (schedule.holidays.some((holiday) => holiday.date === date)) return [];
  const hours = schedule.hours[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (!hours) return [];
  const midnight = startOfIstDate(date).getTime();
  const times: Date[] = [];
  for (let minute = hours.open; minute + LAST_ARRIVAL_MINUTES <= hours.close; minute += SLOT_MINUTES) {
    const at = midnight + minute * MINUTE;
    if (at >= earliest) times.push(new Date(at));
  }
  return times;
}

export const isOffered = (schedule: Schedule, arrivalAt: Date, now: Date, earliest?: number) =>
  arrivalTimes(schedule, istDate(arrivalAt), now, earliest).some((time) => time.getTime() === arrivalAt.getTime());

/** The quarter-hours during which a booking holds its seats. */
export const blocksFrom = (arrivalAt: Date) =>
  Array.from({ length: SEATING_MINUTES / SLOT_MINUTES }, (_, i) => new Date(arrivalAt.getTime() + i * SLOT_MINUTES * MINUTE));
