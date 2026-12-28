import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  APP_ORIGINS: z
    .string()
    .min(1)
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.url()).min(1)),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a MongoDB connection string'),
  MONGODB_DB: z.string().min(1).max(60),
  /** Address used in email links. Defaults to the first allowed origin. */
  PUBLIC_URL: z.union([z.literal(''), z.url()]).default(''),
  /** Example: smtps://name:app-password@smtp.example.com. Empty keeps emails in the database only. */
  SMTP_URL: z
    .string()
    .regex(/^(smtps?:\/\/.+)?$/, 'must be an smtp:// or smtps:// address')
    .default(''),
  MAIL_FROM: z.string().max(200).default(''),
  /** Where restaurant sign-ups are sent. Empty means every admin account. */
  ADMIN_EMAIL: z.union([z.literal(''), z.email()]).default(''),
});

/** What Vercel already knows about itself. Anything set by the owner wins. */
export function vercelDefaults(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const hosts = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL].filter(Boolean);
  return { NODE_ENV: 'production', TRUST_PROXY_HOPS: '1', ...(hosts.length > 0 ? { APP_ORIGINS: hosts.map((h) => `https://${h}`).join(',') } : {}) };
}

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    // Names and reasons only: values may contain credentials.
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  if (result.data.NODE_ENV === 'production' && result.data.APP_ORIGINS.some((o) => !o.startsWith('https://'))) {
    throw new Error('Invalid environment configuration:\n  APP_ORIGINS: must use https in production');
  }
  if (result.data.SMTP_URL && !result.data.MAIL_FROM) {
    throw new Error('Invalid environment configuration:\n  MAIL_FROM: is required when SMTP_URL is set');
  }
  return result.data;
}
