"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { notify } from "@/lib/email";
import { logAudit } from "@/lib/auditLog";

async function loadAuthorizedPendingScore(scoreId: number, approverId: number) {
  const score = await prisma.weeklyScore.findUnique({ where: { id: scoreId } });
  if (!score || score.status !== "PENDING" || score.currentApproverId !== approverId) {
    return null;
  }
  return score;
}

export async function approveScoreAction(formData: FormData) {
  const user = await requireUser();
  const scoreId = Number(formData.get("scoreId"));

  const score = await loadAuthorizedPendingScore(scoreId, user.id);
  if (!score) {
    redirect(`/approvals?error=${encodeURIComponent("This score is no longer awaiting your approval.")}`);
  }

  const currentStep = await prisma.approvalStep.findFirst({
    where: { weeklyScoreId: scoreId, approverId: user.id, status: "PENDING" },
  });
  if (!currentStep) {
    redirect(`/approvals?error=${encodeURIComponent("Approval step not found.")}`);
  }

  const nextStep = await prisma.approvalStep.findFirst({
    where: { weeklyScoreId: scoreId, stepOrder: currentStep.stepOrder + 1 },
  });

  await prisma.$transaction([
    prisma.approvalStep.update({
      where: { id: currentStep.id },
      data: { status: "APPROVED", decidedAt: new Date() },
    }),
    prisma.weeklyScore.update({
      where: { id: scoreId },
      data: nextStep
        ? { currentApproverId: nextStep.approverId }
        : { status: "APPROVED", currentApproverId: null },
    }),
  ]);

  if (nextStep) {
    const [nextApprover, targetUser] = await Promise.all([
      prisma.user.findUnique({ where: { id: nextStep.approverId }, select: { id: true, email: true } }),
      prisma.user.findUnique({ where: { id: score.targetUserId }, select: { fullName: true } }),
    ]);
    await notify("SCORE_SUBMITTED", {
      userId: nextApprover?.id,
      to: nextApprover?.email,
      subject: `Score pending your approval — ${targetUser?.fullName ?? "a team member"}`,
      text: `${targetUser?.fullName ?? "A team member"}'s week ${score.isoWeek} score (${Math.round(
        score.averagePercent,
      )}%) is pending your approval in KPI Scorecard.`,
      link: "/approvals",
    });
    await logAudit({
      actorId: user.id,
      action: "SCORE_STEP_APPROVED",
      targetUserId: score.targetUserId,
      details: `Approved week ${score.isoWeek} score at step ${currentStep.stepOrder}; advanced to next approver.`,
    });
  } else {
    const targetUser = await prisma.user.findUnique({
      where: { id: score.targetUserId },
      select: { id: true, email: true },
    });
    await notify("SCORE_APPROVED", {
      userId: targetUser?.id,
      to: targetUser?.email,
      subject: `Your week ${score.isoWeek} score was approved`,
      text: `Your week ${score.isoWeek} score (${Math.round(
        score.averagePercent,
      )}%) has been fully approved in KPI Scorecard.`,
      link: "/me",
    });
    await logAudit({
      actorId: user.id,
      action: "SCORE_APPROVED",
      targetUserId: score.targetUserId,
      details: `Fully approved week ${score.isoWeek} score (${Math.round(score.averagePercent)}%).`,
    });
  }

  redirect("/approvals");
}

export async function requestChangesAction(formData: FormData) {
  const user = await requireUser();
  const scoreId = Number(formData.get("scoreId"));
  const note = String(formData.get("note") ?? "").trim();

  if (!note) {
    redirect(`/approvals/${scoreId}?error=${encodeURIComponent("Explain what needs to change.")}`);
  }

  const score = await loadAuthorizedPendingScore(scoreId, user.id);
  if (!score) {
    redirect(`/approvals?error=${encodeURIComponent("This score is no longer awaiting your approval.")}`);
  }

  const currentStep = await prisma.approvalStep.findFirst({
    where: { weeklyScoreId: scoreId, approverId: user.id, status: "PENDING" },
  });

  await prisma.$transaction([
    ...(currentStep
      ? [
          prisma.approvalStep.update({
            where: { id: currentStep.id },
            data: { status: "REJECTED", decidedAt: new Date() },
          }),
        ]
      : []),
    prisma.weeklyScore.update({
      where: { id: scoreId },
      data: {
        status: "REJECTED",
        currentApproverId: null,
        rejectionNote: note,
        rejectedById: user.id,
        rejectedAt: new Date(),
      },
    }),
  ]);

  const scorer = await prisma.user.findUnique({
    where: { id: score.scorerId },
    select: { id: true, email: true },
  });
  await notify("SCORE_REJECTED", {
    userId: scorer?.id,
    to: scorer?.email,
    subject: `Changes requested — week ${score.isoWeek} score`,
    text: `${user.fullName} requested changes to the week ${score.isoWeek} score you submitted:\n\n"${note}"`,
    link: "/team",
  });

  await logAudit({
    actorId: user.id,
    action: "SCORE_REJECTED",
    targetUserId: score.targetUserId,
    details: `Requested changes to week ${score.isoWeek} score: "${note}"`,
  });

  redirect("/approvals");
}
