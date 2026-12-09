import { SCORING_ENABLED, isScoringPath } from "@/lib/features";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Optimistic check only: redirects when the session cookie is missing.
// Full verification (signature, expiry, active user) happens in requireUser()
// on every page/action — this just avoids a flash of protected UI.
export function proxy(request: NextRequest) {
  if (!SCORING_ENABLED && isScoringPath(request.nextUrl.pathname)) return NextResponse.redirect(new URL("/home", request.url), 303);
  const hasSessionCookie = request.cookies.has("session");

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    // Remember where they were going so login can send them back (safeNextPath re-checks it at login).
    const wanted = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    if (wanted !== "/" && wanted !== "/login") loginUrl.searchParams.set("next", wanted);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Public fonts, the Xpert Digital logos under /brand and the tab/home-screen icons must load on the unauthenticated login page.
  // Excludes /api/** too — API routes (e.g. /api/cron/reminders) handle their
  // own auth and are hit by server-to-server callers with no session cookie
  // (Vercel Cron, external schedulers) — redirecting them to the /login page
  // would silently break them instead of ever reaching that auth check.
  matcher: ["/((?!login|api|fonts/|brand/|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png).*)"],
};
