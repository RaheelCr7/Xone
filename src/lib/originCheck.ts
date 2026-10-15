/**
 * Mutating route handlers must confirm the request came from our own site (server actions are checked by Next itself).
 * Behind nginx the real host arrives in X-Forwarded-Host, so both are considered.
 */
export function isSameOrigin(headers: { get(name: string): string | null }): boolean {
  const origin = headers.get("origin");
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [headers.get("x-forwarded-host"), headers.get("host")].filter((h): h is string => !!h).map((h) => h.split(",")[0].trim());
  return hosts.includes(originHost);
}
