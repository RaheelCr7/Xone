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
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico).*)"],
};
