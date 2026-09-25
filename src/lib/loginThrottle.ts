import { clearRateLimit, consumeRateLimit } from "@/lib/sharedRateLimit";

const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;

/** The first five attempts may authenticate; subsequent attempts are throttled. */
export async function consumeLoginAttempt(key: string, now = new Date()) {
  return consumeRateLimit("login", key, 5, WINDOW_MS, { now, blockMs: BLOCK_MS });
}

export async function clearLoginFailures(key: string): Promise<void> {
  await clearRateLimit("login", key);
}
