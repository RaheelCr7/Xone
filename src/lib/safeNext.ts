/**
 * Where to go after login. Only same-site relative paths are accepted, so `next` can never become an open redirect.
 * (The IT Service Desk applies a stricter allowlist of its own.)
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/home"): string {
  if (!raw) return fallback;
  if (raw.length > 500) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  if (/^\/[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return fallback;
  const path = raw.split(/[?#]/)[0];
  if (path === "/login" || path.startsWith("/login/")) return fallback;
  return raw;
}
