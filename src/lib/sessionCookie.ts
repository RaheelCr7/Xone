/** Explicit HTTP override for trusted local-network testing; production defaults to HTTPS. */
export function sessionCookieSecure(): boolean {
  const configured = process.env.SESSION_COOKIE_SECURE;
  if (configured === "false") return false;
  if (configured === "true") return true;
  return process.env.NODE_ENV === "production";
}
