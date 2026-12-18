import 'dotenv/config';
import { z } from 'zod';

/**
 * Validates and types every environment variable the app relies on.
 * If anything is missing or malformed, the process exits immediately with a
 * clear message instead of failing later with a cryptic runtime error.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  JWT_SECRET: z
    .string()
    .min(16, "JWT_SECRET must be at least 16 characters"),

  JWT_EXPIRES_IN: z.string().default("7d"),

  BCRYPT_SALT_ROUNDS: z.coerce
    .number()
    .int()
    .min(8)
    .max(15)
    .default(10),

  CORS_ORIGIN: z.string().default("*"),

  GOOGLE_CLIENT_ID: z.string(),

  // Razorpay
  RAZORPAY_KEY_ID: z.string(),

  RAZORPAY_KEY_SECRET: z.string(),

  RAZORPAY_WEBHOOK_SECRET: z.string(),

  // Google Play Billing (service-account JSON may be stored directly or base64 encoded)
  GOOGLE_PLAY_PACKAGE_NAME: z.string().default('com.flexiwalls.app'),
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: z.string().optional(),
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64: z.string().optional(),
  GOOGLE_PLAY_MONTHLY_PRODUCT_ID: z.string().default('flexiwalls_premium_monthly'),
  GOOGLE_PLAY_YEARLY_PRODUCT_ID: z.string().default('flexiwalls_premium_yearly'),
  GOOGLE_PLAY_LIFETIME_PRODUCT_ID: z.string().default('flexiwalls_premium_lifetime'),
  R2_ACCOUNT_ID: z.string(),
  R2_ACCESS_KEY_ID: z.string(),
  R2_SECRET_ACCESS_KEY: z.string(),
  R2_BUCKET_NAME: z.string().min(1),
  R2_PRIVATE_BUCKET_NAME: z.string().min(1).optional(),
  PUBLIC_API_ORIGIN: z.string().url().optional(),
  REQUIRE_GUEST_CREDENTIAL: z.enum(['true', 'false']).default('false'),
  GUEST_NETWORK_DAILY_LIMIT: z.coerce.number().int().min(5).max(200).default(25),
  R2_PUBLIC_URL: z.string().url(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error(
    '❌ Invalid environment variables:\n',
    JSON.stringify(z.flattenError(parsed.error).fieldErrors, null, 2),
  );
  process.exit(1);
}

export const env = parsed.data;
if (env.R2_PRIVATE_BUCKET_NAME && env.R2_PRIVATE_BUCKET_NAME === env.R2_BUCKET_NAME) {
  throw new Error('R2_PRIVATE_BUCKET_NAME must be a separate non-public bucket.');
}
if (env.NODE_ENV === 'production' && env.PUBLIC_API_ORIGIN &&
    (new URL(env.PUBLIC_API_ORIGIN).protocol !== 'https:' || new URL(env.PUBLIC_API_ORIGIN).pathname !== '/')) {
  throw new Error('PUBLIC_API_ORIGIN must be an HTTPS origin.');
}
export type Env = typeof env;
