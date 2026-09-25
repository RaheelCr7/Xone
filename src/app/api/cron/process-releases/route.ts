import { NextResponse } from "next/server";
import { activateDueAssignments, processDueReleases } from "@/lib/resourceReleases";

function isAuthorized(request: Request, secret: string): boolean {
   if (request.headers.get("authorization") === `Bearer ${secret}`) return true;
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

   const released = await processDueReleases();
   const activated = await activateDueAssignments();
   return NextResponse.json({ ok: true, released, activated });
}

export async function GET(request: Request) {
   return handle(request);
}

export async function POST(request: Request) {
   return handle(request);
}
