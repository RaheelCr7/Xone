import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Optimistic check only: redirects when the session cookie is missing.
// Full verification (signature, expiry, active user) happens in requireUser()
// on every page/action — this just avoids a flash of protected UI.
export function proxy(request: NextRequest) {
  const hasSessionCookie = request.cookies.has("session");

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Excludes /api/** too — API routes (e.g. /api/cron/reminders) handle their
  // own auth and are hit by server-to-server callers with no session cookie
  // (Vercel Cron, external schedulers) — redirecting them to the /login page
  // would silently break them instead of ever reaching that auth check.
  matcher: ["/((?!login|api|_next/static|_next/image|favicon.ico).*)"],
};
