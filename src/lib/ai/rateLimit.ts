import { consumeRateLimit } from "@/lib/sharedRateLimit";

const MAX_REQUESTS_PER_MINUTE = 10;
const WINDOW_MS = 60 * 1000; // 1 minute

export async function rateLimitCheck(userId: number): Promise<{ allowed: boolean; retryAfter?: number }> {
   return consumeRateLimit("ai", String(userId), MAX_REQUESTS_PER_MINUTE, WINDOW_MS);
}
