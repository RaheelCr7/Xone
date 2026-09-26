import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Liveness/readiness for uptime monitors. Public by design, so it reports only booleans and counts —
 * never hostnames, keys, users or error text.
 */
export async function GET() {
  const started = Date.now();
  let database = false;
  let migrationsPending: boolean | null = null;
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = true;
    const rows = await prisma.$queryRaw<{ pending: bigint | number }[]>`
      SELECT COUNT(*) AS pending FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`;
    migrationsPending = Number(rows[0]?.pending ?? 0) > 0;
  } catch {
    // reported through the flags below
  }
  const body = {
    status: database && migrationsPending !== true ? "ok" : "degraded",
    database,
    migrationsPending,
    aiConfigured: process.env.AI_ENABLED === "true" && !!process.env.AI_API_KEY,
    emailConfigured: !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD),
    appUrlConfigured: !!process.env.APP_URL,
    responseMs: Date.now() - started,
  };
  return NextResponse.json(body, { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
