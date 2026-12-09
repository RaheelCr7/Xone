"use server";


import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { notify } from "@/lib/email";
import { writeOperationalAudit } from "@/lib/auditLog";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";

async function loadAuthorizedPendingScore(scoreId: number, approverId: number) {
  const score = await prisma.weeklyScore.findUnique({ where: { id: scoreId }, include: { reviewPeriod: { select: { label: true } } } });
  if (!score || score.status !== "PENDING" || score.currentApproverId !== approverId) {
    return null;
  }
  return score;
}

async function afterCommitNotification(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error("Score decision committed, but notification delivery failed.", error);
  }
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

  await prisma.$transaction(async (tx) => {
    const stepUpdate = await tx.approvalStep.updateMany({
      where: { id: currentStep.id, approverId: user.id, status: "PENDING" },
      data: { status: "APPROVED", decidedAt: new Date() },
    });
    if (stepUpdate.count !== 1) throw new Error("Approval race: this step was already decided.");
    const scoreUpdate = await tx.weeklyScore.updateMany({
      where: { id: scoreId, status: "PENDING", currentApproverId: user.id, revision: score.revision },
      data: nextStep
        ? { currentApproverId: nextStep.approverId, revision: { increment: 1 } }
        : { status: "APPROVED", currentApproverId: null, revision: { increment: 1 } },
    });
    if (scoreUpdate.count !== 1) throw new Error("Approval race: this score was already changed.");
    await writeOperationalAudit(tx, {
      category: "USER", actorId: user.id,
      action: nextStep ? "SCORE_STEP_APPROVED" : "SCORE_APPROVED",
      targetUserId: score.targetUserId,
      details: nextStep
        ? `Approved ${scorePeriodLabel(score)} score at step ${currentStep.stepOrder}; advanced to next approver.`
        : `Fully approved ${scorePeriodLabel(score)} score (${Math.round(score.averagePercent)}%).`,
    });
  });

  await afterCommitNotification(async () => {
  if (nextStep) {
    const [nextApprover, targetUser] = await Promise.all([
      prisma.user.findUnique({ where: { id: nextStep.approverId }, select: { id: true, email: true } }),
      prisma.user.findUnique({ where: { id: score.targetUserId }, select: { fullName: true } }),
    ]);
    await notify("SCORE_SUBMITTED", {
      userId: nextApprover?.id,
      to: nextApprover?.email,
      subject: `Score pending your approval — ${targetUser?.fullName ?? "a team member"}`,
      text: `${targetUser?.fullName ?? "A team member"}'s ${scorePeriodLabel(score)} score (${Math.round(
        score.averagePercent,
      )}%) is pending your approval in the XD Resource Portal.`,
      link: "/approvals",
    });
  } else {
    const targetUser = await prisma.user.findUnique({
      where: { id: score.targetUserId },
      select: { id: true, email: true },
    });
    await notify("SCORE_APPROVED", {
      userId: targetUser?.id,
      to: targetUser?.email,
      subject: `Your ${scorePeriodLabel(score)} score was approved`,
      text: `Your ${scorePeriodLabel(score)} score (${Math.round(
        score.averagePercent,
      )}%) has been fully approved in the XD Resource Portal.`,
      link: "/me",
    });
  }
  });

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

  await prisma.$transaction(async (tx) => {
    if (currentStep) {
      const stepUpdate = await tx.approvalStep.updateMany({
        where: { id: currentStep.id, approverId: user.id, status: "PENDING" },
        data: { status: "REJECTED", decidedAt: new Date() },
      });
      if (stepUpdate.count !== 1) throw new Error("Approval race: this step was already decided.");
    }
    const scoreUpdate = await tx.weeklyScore.updateMany({
      where: { id: scoreId, status: "PENDING", currentApproverId: user.id, revision: score.revision },
      data: {
        status: "REJECTED",
        currentApproverId: null,
        rejectionNote: note,
        rejectedById: user.id,
        rejectedAt: new Date(),
        revision: { increment: 1 },
      },
    });
    if (scoreUpdate.count !== 1) throw new Error("Approval race: this score was already changed.");
    await writeOperationalAudit(tx, {
      category: "USER", actorId: user.id, action: "SCORE_REJECTED",
      targetUserId: score.targetUserId,
      details: `Requested changes to ${scorePeriodLabel(score)} score: "${note}"`,
    });
  });

  await afterCommitNotification(async () => {
  const scorer = await prisma.user.findUnique({
    where: { id: score.scorerId },
    select: { id: true, email: true },
  });
  await notify("SCORE_REJECTED", {
    userId: scorer?.id,
    to: scorer?.email,
    subject: `Changes requested — ${scorePeriodLabel(score)} score`,
    text: `${user.fullName} requested changes to the ${scorePeriodLabel(score)} score you submitted:\n\n"${note}"`,
    link: "/team",
  });
  });

  redirect("/approvals");
}
