"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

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

  redirect("/approvals");
}
