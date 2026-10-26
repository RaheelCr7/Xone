import { clearRateLimit, consumeRateLimit } from "@/lib/sharedRateLimit";

const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;

/** Attempts per client address in the window before further logins are refused (counts successes too). */
export const IP_ATTEMPT_LIMIT = 50;
/** Attempts per username in the window before each further attempt is slowed down (never refused). */
export const USERNAME_ATTEMPT_LIMIT = 5;
/** Extra wait applied to attempts beyond USERNAME_ATTEMPT_LIMIT, so password spraying one account stays slow. */
export const SLOWDOWN_MS = 2000;

/**
 * Blocking limit, keyed by the client's address. Only the address can be blocked: a per-username block would let
 * anyone lock a colleague out just by typing their username with wrong passwords.
 */
export async function consumeLoginIpAttempt(ip: string, now = new Date()) {
  return consumeRateLimit("login-ip", ip, IP_ATTEMPT_LIMIT, WINDOW_MS, { now, blockMs: BLOCK_MS });
}

/** Soft limit keyed by username: beyond USERNAME_ATTEMPT_LIMIT the caller adds SLOWDOWN_MS, but still checks the password. */
export async function consumeLoginAttempt(key: string, now = new Date()) {
  return consumeRateLimit("login", key, USERNAME_ATTEMPT_LIMIT, WINDOW_MS, { now, blockMs: BLOCK_MS });
}

export async function clearLoginFailures(key: string): Promise<void> {
  await clearRateLimit("login", key);
}
