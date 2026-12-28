import { IST_OFFSET_MINUTES, type DayHours, type BookingStatus, type RestaurantStatus } from '@pof/shared';

const zone = { timeZone: 'Asia/Kolkata' } as const;
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const timeFormat = new Intl.DateTimeFormat('en-IN', { ...zone, hour: 'numeric', minute: '2-digit', hour12: true });
const dayFormat = new Intl.DateTimeFormat('en-IN', { ...zone, weekday: 'short', day: 'numeric', month: 'short' });

/** Whole rupees stay short (₹95); anything else shows both decimals (₹236.25). */
export function rupees(paise: number) {
  const text = money.format(paise / 100);
  return /\.\d$/.test(text) ? `${text}0` : text;
}
export const istDate = (at: Date) => new Date(at.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
export const timeOf = (iso: string) =>
  timeFormat
    .format(new Date(iso))
    .replace(/\u202f/g, ' ')
    .toLowerCase();

export function dayOf(date: string, now = new Date()) {
  if (date === istDate(now)) return 'Today';
  if (date === istDate(new Date(now.getTime() + 86_400_000))) return 'Tomorrow';
  return dayFormat.format(new Date(`${date}T12:00:00+05:30`));
}
export const dayAndTime = (iso: string, now = new Date()) => `${dayOf(istDate(new Date(iso)), now)}, ${timeOf(iso)}`;

export const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};
export const hoursText = (hours: DayHours | undefined) =>
  hours ? `${clock(hours.open)} to ${hours.close === 1440 ? 'midnight' : clock(hours.close)}` : 'Closed';
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const STATUS_LABEL: Record<BookingStatus, string> = {
  requested: 'Waiting for a reply',
  confirmed: 'Table confirmed',
  preparing: 'Cooking now',
  ready: 'Ready for you',
  seated: 'At the table',
  completed: 'Completed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  no_show: 'Missed',
};
export const REVIEW_LABEL: Record<RestaurantStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  declined: 'Declined',
  suspended: 'Suspended',
};
export const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);
export const dishes = (count: number) => (count === 1 ? '1 dish' : `${count} dishes`);

/** +919845000101 as people read it: +91 98450 00101. */
export const phoneText = (phone: string) => phone.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');

/** "35 min", "1 h 20 min" or "3 days". Never negative. */
export function span(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? '1 day' : `${days} days`;
}

export const PARTS = ['Morning', 'Afternoon', 'Evening'] as const;
export type DayPart = (typeof PARTS)[number];
export function partOf(iso: string): DayPart {
  const hour = new Date(Date.parse(iso) + IST_OFFSET_MINUTES * 60_000).getUTCHours();
  return hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
}

/** Only paths inside this app, so a crafted link cannot send someone elsewhere after signing in. */
export const safeNext = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : null);

/** The day a time picker opens on: the chosen one, else the first with a free table. */
export const openingDate = (chosen: string, restaurant: { nextArrivalAt: string | null; arrivalDates: string[] }) => {
  const at = chosen || restaurant.nextArrivalAt;
  return at ? istDate(new Date(at)) : (restaurant.arrivalDates[0] ?? '');
};
