import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Thumbs up/down on one of the caller's own AI answers. */
export async function POST(request: Request) {
   const user = await requireUser();
   const body = await request.json().catch(() => null) as { interactionId?: unknown; feedback?: unknown } | null;
   const id = Number(body?.interactionId);
   const feedback = body?.feedback;
   if (!Number.isInteger(id) || id <= 0 || (feedback !== "UP" && feedback !== "DOWN")) {
      return NextResponse.json({ error: "Invalid feedback." }, { status: 400 });
   }
   const updated = await prisma.aIInteraction.updateMany({ where: { id, userId: user.id }, data: { feedback, feedbackAt: new Date() } });
   if (updated.count !== 1) return NextResponse.json({ error: "Answer not found." }, { status: 404 });
   return NextResponse.json({ ok: true });
}
