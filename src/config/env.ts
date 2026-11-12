// ============================================================================
// FILE: src/config/env.ts
// Validated Environment Configuration with Production Safety Checks
// ============================================================================
import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_TIMEZONE: z.literal('Asia/Tashkent').default('Asia/Tashkent'),
    DATABASE_URL: z.string().min(10, 'DATABASE_URL kiritilishi shart'),
    COOKIE_SECRET: z
      .string()
      .min(32, 'COOKIE_SECRET kamida 32 ta belgidan iborat bo‘lishi shart'),
    SESSION_COOKIE_NAME: z.string().min(3).default('lamberti_sid'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
    CORS_ALLOWED_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((val) =>
        val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      ),
    MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
    ACCOUNT_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  })
  .superRefine((data, ctx) => {
    if (data.CORS_ALLOWED_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ALLOWED_ORIGINS'],
        message:
          'Credentialed cookie autentifikatsiyasi bilan CORS_ALLOWED_ORIGINS ichida "*" bo‘lishi qat’iyan taqiqlanadi',
      });
    }
    if (
      data.NODE_ENV === 'production' &&
      data.COOKIE_SECRET.includes('CHANGE_ME')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECRET'],
        message: 'Production muhitida namuna COOKIE_SECRET ishlatilishi mumkin emas',
      });
    }
  });

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`[LAMBERTI OS ENV XATOLIGI] ${formatted}`);
  }
  return parsed.data;
}
