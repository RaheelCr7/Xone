import { z } from "zod";

// Server configuration, read once and validated. Not marked "server-only" because the seed and ops scripts load the
// Prisma client (and therefore this file) under plain Node; it must simply never be imported by client components.

const blank = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);
const optionalString = () => z.preprocess(blank, z.string().optional());
const optionalInt = (fallback: number, minimum = 0) => z.preprocess(blank, z.coerce.number().int().min(minimum).default(fallback));
const flag = () => z.preprocess((value) => value === "true", z.boolean());

const envSchema = z.object({
  NODE_ENV: z.preprocess(blank, z.enum(["development", "production", "test"]).default("development")),

  DATABASE_URL: z.string({ error: "DATABASE_URL is required (mysql://user:password@host:port/database)." }).min(1, "DATABASE_URL is required."),
  DATABASE_SSL: flag(),
  SESSION_SECRET: z.string({ error: "SESSION_SECRET is required (generate with: openssl rand -base64 32)." }).min(1, "SESSION_SECRET is required."),

  APP_URL: optionalString(),
  APP_TIMEZONE: optionalString(),
  /** Comma-separated ISO weekday numbers (1 = Monday … 7 = Sunday) that count as working days. */
  WORKING_DAYS: optionalString(),
  CRON_SECRET: optionalString(),
  ERROR_WEBHOOK_URL: optionalString(),

  SMTP_HOST: optionalString(),
  SMTP_PORT: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  SMTP_USER: optionalString(),
  SMTP_PASSWORD: optionalString(),
  SMTP_FROM: optionalString(),

  AI_ENABLED: flag(),
  AI_PROVIDER: optionalString(),
  AI_BASE_URL: optionalString(),
  AI_MODEL: optionalString(),
  AI_API_KEY: optionalString(),
  AI_THINKING: optionalString(),
  AI_TIMEOUT: optionalInt(30_000, 1),
  AI_MAX_TOKENS: optionalInt(2048, 1),
  /** Model-backed questions per person per day; 0 means unlimited. */
  AI_DAILY_LIMIT_PER_USER: optionalInt(100),

  // Test and seed tooling only.
  XONE_DB_TEST_URL: optionalString(),
  XONE_ALLOW_DESTRUCTIVE_SEED: flag(),
  XONE_DISPOSABLE_DB: flag(),
});

export type Env = z.output<typeof envSchema>;

let cached: Env | null = null;

/** Parses process.env once. Throws a readable error naming every missing or malformed variable. */
export function getEnv(): Env {
  if (cached) return cached;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`);
    throw new Error(`Invalid server configuration:\n  ${problems.join("\n  ")}`);
  }
  cached = result.data;
  return cached;
}

/** Called at boot (instrumentation.ts) so a misconfigured server fails before it serves a request. */
export function validateEnv(): Env {
  return getEnv();
}

/** Tests only: forget the parsed values so the next getEnv() reads process.env again. */
export function resetEnvCache(): void {
  cached = null;
}
