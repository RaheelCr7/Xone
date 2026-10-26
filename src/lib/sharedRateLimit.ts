import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type RateLimitScope = "login" | "login-ip" | "ai";

export interface RateLimitDecision {
  allowed: boolean;
  retryAfter?: number;
}

/** MySQL is the authoritative counter shared by every application process. */
export async function consumeRateLimit(
  scope: RateLimitScope,
  rawKey: string,
  limit: number,
  windowMs: number,
  options: { now?: Date; blockMs?: number } = {},
): Promise<RateLimitDecision> {
  const now = options.now ?? new Date();
  const keyHash = createHash("sha256").update(scope).update("\0").update(rawKey).digest("hex");
  const initialExpiry = new Date(now.getTime() + windowMs);

  for (let retry = 0; retry < 8; retry++) {
  try {
  return await prisma.$transaction(async (tx) => {
    // The composite primary key serializes concurrent first-use inserts.
    await tx.$executeRaw`INSERT IGNORE INTO RateLimitBucket (scope, keyHash, count, expiresAt, createdAt, updatedAt)
      VALUES (${scope}, ${keyHash}, 0, ${initialExpiry}, ${now}, ${now})`;
    const rows = await tx.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
      SELECT count, expiresAt FROM RateLimitBucket
      WHERE scope = ${scope} AND keyHash = ${keyHash} FOR UPDATE`;
    const bucket = rows[0];
    if (!bucket) throw new Error("Rate-limit bucket unavailable.");

    const expired = bucket.expiresAt.getTime() <= now.getTime();
    const currentCount = expired ? 0 : Number(bucket.count);
    const expiresAt = expired ? initialExpiry : bucket.expiresAt;
    if (currentCount >= limit) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000)) };
    }

    const nextCount = currentCount + 1;
    const nextExpiry = options.blockMs && nextCount === limit
      ? new Date(now.getTime() + options.blockMs)
      : expiresAt;
    await tx.rateLimitBucket.update({
      where: { scope_keyHash: { scope, keyHash } },
      data: { count: nextCount, expiresAt: nextExpiry },
    });
    return { allowed: true };
  }, { maxWait: 5000, timeout: 10000, isolationLevel: "ReadCommitted" });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (retry === 7 || !(/1213|Deadlock|deadlock/.test(detail) || code === "P2034")) throw error;
    await new Promise((resolve) => setTimeout(resolve, Math.min(100, 5 * (retry + 1) * (retry + 1))));
  }
  }
  throw new Error("Rate-limit transaction could not complete.");
}

export async function clearRateLimit(scope: RateLimitScope, rawKey: string): Promise<void> {
  const keyHash = createHash("sha256").update(scope).update("\0").update(rawKey).digest("hex");
  await prisma.rateLimitBucket.deleteMany({ where: { scope, keyHash } });
}
