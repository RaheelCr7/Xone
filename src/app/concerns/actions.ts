"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { notify } from "@/lib/email";
import { logAudit } from "@/lib/auditLog";

function fail(message: string): never {
  redirect(`/concerns?error=${encodeURIComponent(message)}`);
}

export async function raiseConcernAction(formData: FormData) {
  const user = await requireUser();

  const weeklyScoreId = Number(formData.get("weeklyScoreId"));
  const note = String(formData.get("note") ?? "").trim();
  if (!note) fail("Explain what you'd like reviewed before submitting.");

  const score = await prisma.weeklyScore.findUnique({ where: { id: weeklyScoreId } });
  if (!score || score.targetUserId !== user.id) {
    fail("You can only raise a concern about your own score.");
  }

  const existingOpen = await prisma.concern.findFirst({
    where: { weeklyScoreId, raisedById: user.id, status: "OPEN" },
  });
  if (existingOpen) fail("You already have an open concern for this score.");

  await prisma.concern.create({
    data: { weeklyScoreId, raisedById: user.id, note },
  });

  const [manager, topOfHierarchyUsers] = await Promise.all([
    user.reportsToId
      ? prisma.user.findUnique({ where: { id: user.reportsToId }, select: { id: true, email: true } })
      : Promise.resolve(null),
    prisma.user.findMany({
      where: { isActive: true, role: { isTopOfHierarchy: true } },
      select: { id: true, email: true },
    }),
  ]);

  const recipients = new Map<number, string>();
  if (manager?.email) recipients.set(manager.id, manager.email);
  for (const u of topOfHierarchyUsers) {
    if (u.email) recipients.set(u.id, u.email);
  }

  const subject = `Concern raised about ${user.fullName}'s week ${score.isoWeek} score`;
  const text = `${user.fullName} raised a concern about their week ${score.isoWeek} score (${Math.round(
    score.averagePercent,
  )}%):\n\n"${note}"\n\nReview it under Concerns in KPI Scorecard.`;

  await Promise.all(
    Array.from(recipients.entries()).map(([recipientId, to]) =>
      notify("CONCERN_RAISED", { userId: recipientId, to, subject, text, link: "/concerns" }),
    ),
  );

  await logAudit({
    actorId: user.id,
    action: "CONCERN_RAISED",
    targetUserId: user.id,
    details: `Raised a concern about the week ${score.isoWeek} score: "${note}"`,
  });

  revalidatePath("/concerns");
  redirect("/concerns?raised=1");
}

export async function resolveConcernAction(formData: FormData) {
  const user = await requireUser();

  const concernId = Number(formData.get("concernId"));
  const resolutionNote = String(formData.get("resolutionNote") ?? "").trim();

  const concern = await prisma.concern.findUnique({
    where: { id: concernId },
    include: { raisedBy: true },
  });
  if (!concern) fail("Concern not found.");
  if (concern.status !== "OPEN") fail("This concern has already been resolved.");

  const authorized = user.role?.isTopOfHierarchy || concern.raisedBy.reportsToId === user.id;
  if (!authorized) fail("You're not authorized to resolve this concern.");

  await prisma.concern.update({
    where: { id: concernId },
    data: {
      status: "RESOLVED",
      resolutionNote: resolutionNote || null,
      resolvedById: user.id,
      resolvedAt: new Date(),
    },
  });

  await notify("CONCERN_RESOLVED", {
    userId: concern.raisedById,
    to: concern.raisedBy.email,
    subject: "Your concern has been resolved",
    text: `${user.fullName} resolved the concern you raised.${
      resolutionNote ? `\n\nResponse: "${resolutionNote}"` : ""
    }`,
    link: "/concerns",
  });

  await logAudit({
    actorId: user.id,
    action: "CONCERN_RESOLVED",
    targetUserId: concern.raisedById,
    details: resolutionNote || undefined,
  });

  revalidatePath("/concerns");
  redirect("/concerns?resolved=1");
}
