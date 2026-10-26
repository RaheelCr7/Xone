import pino from "pino";

/**
 * Structured server logging: one JSON line per event, with a level, so the office server's journal and Vercel's
 * log drain can filter and search them. Use `log.child({ module })` for a module-tagged logger.
 */
export const log = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug"),
  base: { app: "xone" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: { paths: ["password", "passwordHash", "token", "authorization", "cookie", "*.password", "*.passwordHash"], censor: "[redacted]" },
});

export type Logger = typeof log;
