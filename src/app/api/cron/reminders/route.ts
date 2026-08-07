import { NextResponse } from "next/server";
import { sendReminders } from "@/lib/reminders";

/**
 * Triggered by an external scheduler (cron, launchd, a hosted cron
 * service, etc.) — this app has no built-in scheduler of its own. Set
 * CRON_SECRET in .env, then have your scheduler send:
 *   POST /api/cron/reminders
 *   header: x-cron-secret: <the same value>
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 501 });
  }

  if (request.headers.get("x-cron-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await sendReminders();
  return NextResponse.json({ ok: true, ...summary });
}
