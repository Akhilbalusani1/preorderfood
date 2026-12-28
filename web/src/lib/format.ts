import { IST_OFFSET_MINUTES, type DayHours, type OrderStatus } from '@pof/shared';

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

export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'Waiting for the kitchen',
  accepted: 'Accepted',
  preparing: 'Being prepared',
  ready: 'Ready to collect',
  collected: 'Collected',
  declined: 'Declined',
  cancelled: 'Cancelled',
  no_show: 'Not collected',
};

/** Only paths inside this app, so a crafted link cannot send someone elsewhere after signing in. */
export const safeNext = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : null);
