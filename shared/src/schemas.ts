import { z } from 'zod';
import { MAX_LINES, MAX_QUANTITY, ORDER_STATUSES } from './rules.ts';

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

const page = z.coerce.number().int().min(1).max(500).default(1);
export const browseQuerySchema = z.strictObject({
  q: z.string().trim().max(60).default(''),
  cuisine: z.string().trim().max(40).default(''),
  page,
});
export const slotsQuerySchema = z.strictObject({ date: dateSchema });
export const pageQuerySchema = z.strictObject({ page });
export const myOrdersQuerySchema = z.strictObject({ view: z.enum(['active', 'past']).default('active'), page });
export const staffOrdersQuerySchema = z.strictObject({ view: z.enum(['active', 'past']).default('active'), page });

const lines = z
  .array(z.strictObject({ itemId: idSchema, quantity: z.number().int().min(1).max(MAX_QUANTITY, `The limit is ${MAX_QUANTITY} of one item`) }))
  .min(1, 'Add at least one item')
  .max(MAX_LINES)
  .refine((all) => new Set(all.map((line) => line.itemId)).size === all.length, 'Each item may appear only once');

export const quoteSchema = z.strictObject({ restaurantId: idSchema, lines });
export const placeOrderSchema = z.strictObject({
  restaurantId: idSchema,
  lines,
  pickupAt: z.iso.datetime('Choose a pickup time'),
  note: z.string().trim().max(200, 'Use at most 200 characters').default(''),
  /** What the customer was shown. Compared with the server's own total, never used as a price. */
  expectedTotal: z.number().int().min(0),
});
export const idempotencyKeySchema = z.uuid();

export const statusChangeSchema = z
  .strictObject({ to: z.enum(ORDER_STATUSES), reason: z.string().trim().max(160).default('') })
  .refine((v) => !['declined', 'cancelled'].includes(v.to) || v.reason.length >= 3, {
    path: ['reason'],
    message: 'Give the customer a short reason',
  });

export const menuItemSchema = z.strictObject({
  name: text(80, 2),
  description: z.string().trim().max(200).default(''),
  section: text(40, 2),
  price: z.number().int('Enter a valid price').min(100, 'The lowest price is ₹1').max(10_000_00, 'The highest price is ₹10,000'),
  diet: z.enum(['veg', 'egg', 'nonveg']),
  available: z.boolean(),
  stock: z.number().int().min(0).max(9999).nullable(),
});
export const menuItemPatchSchema = menuItemSchema
  .partial()
  .extend({ description: z.string().trim().max(200).optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

const dayHours = z
  .strictObject({ open: z.number().int().min(0).max(1425).multipleOf(15), close: z.number().int().min(15).max(1440).multipleOf(15) })
  .refine((h) => h.close > h.open, 'Closing time must be after opening time')
  .nullable();
export const settingsSchema = z.strictObject({
  acceptingOrders: z.boolean(),
  /** Index 0 is Sunday. Minutes after midnight; null means closed. */
  hours: z.array(dayHours).length(7),
  leadMinutes: z.number().int().min(15).max(240),
  daysAhead: z.number().int().min(0).max(7),
  slotCapacity: z.number().int().min(1).max(100),
});
export const settingsPatchSchema = settingsSchema.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const restaurantSchema = z.strictObject({
  name: text(80, 2),
  slug: slugSchema,
  cuisine: text(40, 2),
  area: text(60, 2),
  address: text(160, 5),
  phone: phoneSchema,
  description: z.string().trim().max(240).default(''),
  taxRateBps: z.number().int().min(0).max(2800),
});
export const restaurantPatchSchema = z
  .strictObject({
    ...restaurantSchema.omit({ slug: true }).partial().shape,
    description: z.string().trim().max(240).optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export const assignStaffSchema = z.strictObject({ email: emailSchema });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
export type StatusChangeInput = z.infer<typeof statusChangeSchema>;
export type MenuItemInput = z.infer<typeof menuItemSchema>;
export type MenuItemPatch = z.infer<typeof menuItemPatchSchema>;
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;
export type RestaurantInput = z.infer<typeof restaurantSchema>;
export type RestaurantPatch = z.infer<typeof restaurantPatchSchema>;
