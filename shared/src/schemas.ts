import { z } from 'zod';
import { BOOKING_STATUSES, MAX_LINES, MAX_PARTY, MAX_QUANTITY, RESTAURANT_STATUSES } from './rules.ts';

const text = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, min > 1 ? `Use at least ${min} characters` : 'This is required')
    .max(max, `Use at most ${max} characters`);

export const idSchema = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid identifier');
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Invalid address')
  .max(80);
export const dateSchema = z.iso.date('Use a date like 2026-01-31');
export const phoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'))
  .transform((value) => (value.startsWith('+91') ? value : `+91${value}`));
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
export const passwordSchema = z.string().min(10, 'Use at least 10 characters').max(128, 'Use at most 128 characters');

export const registerSchema = z.strictObject({
  name: text(80, 2),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
});
export const loginSchema = z.strictObject({ email: emailSchema, password: z.string().min(1, 'Enter your password').max(128) });
export const profileSchema = z.strictObject({ name: text(80, 2), phone: phoneSchema });
export const passwordChangeSchema = z.strictObject({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPassword: passwordSchema,
});

const pageNumber = z.coerce.number().int().min(1).max(500).default(1);
const party = z.number().int().min(1, 'At least one person').max(MAX_PARTY, `For more than ${MAX_PARTY}, call the restaurant`);
/** Photos live on this site only: the bundled demo set, or an upload stored by the server. */
export const photoSchema = z.string().regex(/^(\/photos\/[a-z0-9-]+\.webp|\/api\/v1\/photos\/[a-f0-9]{24})?$/, 'Choose a photo again');

export const browseQuerySchema = z.strictObject({
  q: z.string().trim().max(60).default(''),
  cuisine: z.string().trim().max(40).default(''),
  page: pageNumber,
});
export const slotsQuerySchema = z.strictObject({ date: dateSchema, party: z.coerce.number().int().min(1).max(MAX_PARTY).default(2) });
export const liveQuerySchema = z.strictObject({ after: z.iso.datetime().optional() });
export const pageQuerySchema = z.strictObject({ page: pageNumber });
export const bookingsQuerySchema = z.strictObject({ view: z.enum(['active', 'past']).default('active'), page: pageNumber });

const lines = z
  .array(z.strictObject({ itemId: idSchema, quantity: z.number().int().min(1).max(MAX_QUANTITY, `The limit is ${MAX_QUANTITY} of one dish`) }))
  .min(1, 'Add at least one dish')
  .max(MAX_LINES)
  .refine((all) => new Set(all.map((line) => line.itemId)).size === all.length, 'Each dish may appear only once');

export const quoteSchema = z.strictObject({ restaurantId: idSchema, lines });
export const createBookingSchema = z.strictObject({
  restaurantId: idSchema,
  party,
  arrivalAt: z.iso.datetime('Choose when you will arrive'),
  lines,
  note: z.string().trim().max(200, 'Use at most 200 characters').default(''),
  /** What the guest was shown. Compared with the server's own total, never used as a price. */
  expectedTotal: z.number().int().min(0),
});
export const idempotencyKeySchema = z.uuid();
export const newTimeSchema = z.strictObject({ arrivalAt: z.iso.datetime('Choose a new time') });
export const timeAnswerSchema = z.strictObject({ accept: z.boolean() });
export const messageSchema = z.strictObject({ text: text(500) });

export const statusChangeSchema = z
  .strictObject({ to: z.enum(BOOKING_STATUSES), reason: z.string().trim().max(160).default('') })
  .refine((v) => !['declined', 'cancelled'].includes(v.to) || v.reason.length >= 3, {
    path: ['reason'],
    message: 'Give the guest a short reason',
  });

export const menuItemSchema = z.strictObject({
  name: text(80, 2),
  description: z.string().trim().max(200).default(''),
  section: text(40, 2),
  price: z.number().int('Enter a valid price').min(100, 'The lowest price is ₹1').max(10_000_00, 'The highest price is ₹10,000'),
  diet: z.enum(['veg', 'egg', 'nonveg']),
  photo: photoSchema.default(''),
  available: z.boolean(),
  stock: z.number().int().min(0).max(9999).nullable(),
});
export const menuItemPatchSchema = menuItemSchema
  .partial()
  // Defaults would otherwise blank these fields on every partial update.
  .extend({ description: z.string().trim().max(200).optional(), photo: photoSchema.optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

/** What an admin checks before approval. Owners cannot change these afterwards. */
const identity = {
  name: text(80, 2),
  area: text(60, 2),
  address: text(160, 5),
  licence: z
    .string()
    .trim()
    .regex(/^(\d{14})?$/, 'An FSSAI licence number has 14 digits'),
};
const profile = {
  cuisine: text(40, 2),
  phone: phoneSchema,
  description: z.string().trim().max(240),
  photo: photoSchema,
};
const dayHours = z
  .strictObject({ open: z.number().int().min(0).max(1425).multipleOf(15), close: z.number().int().min(15).max(1440).multipleOf(15) })
  .refine((h) => h.close > h.open, 'Closing time must be after opening time')
  .nullable();
const seats = z.number().int().min(1, 'At least one seat').max(500);
const settings = {
  /** The owner's switch. Off means customers cannot find or open the restaurant. */
  visible: z.boolean(),
  /** Index 0 is Sunday. Minutes after midnight; null means closed. */
  hours: z.array(dayHours).length(7),
  holidays: z
    .array(z.strictObject({ date: dateSchema, reason: z.string().trim().max(60).default('') }))
    .max(60)
    .refine((all) => new Set(all.map((h) => h.date)).size === all.length, 'That date is already a holiday'),
  prepMinutes: z.number().int().min(10).max(240),
  daysAhead: z.number().int().min(0).max(30),
  seats,
};
const somethingToChange = [(v: object) => Object.keys(v).length > 0, 'Nothing to change'] as const;

export const manageRestaurantSchema = z
  .strictObject({ ...identity, ...profile, ...settings })
  .partial()
  .refine(...somethingToChange);
export const adminRestaurantSchema = z
  .strictObject({ ...identity, ...profile, ...settings, taxRateBps: z.number().int().min(0).max(2800), suspended: z.boolean() })
  .partial()
  .refine(...somethingToChange);

export const joinSchema = z.strictObject({
  owner: registerSchema,
  restaurant: z.strictObject({ ...identity, ...profile, photo: photoSchema.default(''), description: profile.description.default(''), seats }),
});
export const reviewSchema = z
  .strictObject({ decision: z.enum(['approve', 'decline']), note: z.string().trim().max(300).default('') })
  .refine((v) => v.decision === 'approve' || v.note.length >= 3, { path: ['note'], message: 'Tell the owner why' });
export const adminListSchema = z.strictObject({ status: z.enum(RESTAURANT_STATUSES).optional(), page: pageNumber });
export const addPersonSchema = z.strictObject({ email: emailSchema });
export const blockSchema = z.strictObject({ blocked: z.boolean() });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type StatusChangeInput = z.infer<typeof statusChangeSchema>;
export type MenuItemInput = z.infer<typeof menuItemSchema>;
export type MenuItemPatch = z.infer<typeof menuItemPatchSchema>;
export type ManageRestaurantPatch = z.infer<typeof manageRestaurantSchema>;
export type AdminRestaurantPatch = z.infer<typeof adminRestaurantSchema>;
export type JoinInput = z.infer<typeof joinSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
