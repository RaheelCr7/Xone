import { NextResponse } from "next/server";
import { clearSession } from "@/lib/auth";
import { isSameOrigin } from "@/lib/originCheck";

/**
 * Sign out from another app on the same host (the IT Service Desk posts a form here).
 * POST only and same-origin only, so a third-party page cannot sign people out.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request.headers)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  await clearSession();
  const proto = (request.headers.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "localhost").split(",")[0].trim();
  return NextResponse.redirect(`${proto}://${host}/login`, 303);
}
