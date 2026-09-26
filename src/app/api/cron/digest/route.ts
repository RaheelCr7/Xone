import { NextResponse } from "next/server";
import { sendWeeklyDigests } from "@/lib/digest";

function isAuthorized(request: Request, secret: string): boolean {
  // Vercel Cron invokes with GET and sets this header automatically from
  // the project's CRON_SECRET env var — no extra scheduler config needed.
  if (request.headers.get("authorization") === `Bearer ${secret}`) return true;
  // Manual/external-scheduler fallback (cron, launchd, a third-party hosted
  // cron service, or the "Send reminders now" button's underlying call).
  if (request.headers.get("x-cron-secret") === secret) return true;
  return false;
}

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 501 });
  }

  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await sendWeeklyDigests();
  return NextResponse.json({ ok: true, ...summary });
}

/** Vercel Cron (see `crons` in vercel.json) hits this with GET. */
export async function GET(request: Request) {
  return handle(request);
}

/**
 * For any other scheduler (cron, launchd, a hosted cron service, etc.):
 *   POST /api/cron/digest
 *   header: x-cron-secret: <CRON_SECRET>
 */
export async function POST(request: Request) {
  return handle(request);
}
