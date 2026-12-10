import { z } from 'zod';

/**
 * Environment contract. Validated once at boot; the app refuses to start with an invalid configuration.
 * Secrets are read only from the environment and are never logged.
 */
const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  DEMO_MODE: bool,
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  // AI bootstrap (database is the source of truth after first boot; model-configuration-requirements §1)
  LLM_PROVIDER: z.enum(['anthropic', 'openai-compatible', 'gemini', 'grok', 'openrouter', 'fake', 'none']).default('none'),
  LLM_MODEL: z.string().optional(),
  LLM_ECONOMICAL_MODEL: z.string().optional(),
  LLM_API_KEY_ENV: z.string().default('ANTHROPIC_API_KEY'),
  LLM_BASE_URL: z.string().url().optional(),
  LLM_FALLBACK_PROVIDER: z.enum(['openai-compatible', 'none']).default('none'),
  LLM_FALLBACK_MODEL: z.string().optional(),
  LLM_FALLBACK_API_KEY_ENV: z.string().default('LLM_FALLBACK_API_KEY'),
  LLM_FALLBACK_BASE_URL: z.string().url().optional(),
  // 32 random bytes, base64 (openssl rand -base64 32). Validated at startup so a malformed key is not
  // silently treated as "no key" (D-07).
  SECRETS_ENCRYPTION_KEY: z
    .string()
    .optional()
    .refine((v) => !v || Buffer.from(v, 'base64').length === 32, 'SECRETS_ENCRYPTION_KEY must be 32 bytes, base64-encoded (openssl rand -base64 32)'),
  EMBEDDING_PROVIDER: z.enum(['local', 'none']).default('local'),
  EMBEDDING_MODEL: z.string().default('Xenova/all-MiniLM-L6-v2'),
  EMBEDDING_MODEL_PATH: z.string().default('./models'),
  AI_PIPELINE_INLINE: bool, // tests: run the pipeline synchronously
  SEED_DEMO_PASSWORD: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}
