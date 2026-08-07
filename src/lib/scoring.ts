import "server-only";
import { prisma } from "@/lib/prisma";
import { getApprovalChain } from "@/lib/hierarchy";
import { currentIsoWeek } from "@/lib/isoWeek";
import { notify } from "@/lib/email";
import type { Rating } from "@/generated/prisma/client";

export const RATING_PERCENT: Record<Rating, number> = {
  MET: 100,
  PARTIAL: 50,
  NOT_MET: 0,
};

export const RATING_LABEL: Record<Rating, string> = {
  MET: "Met",
  PARTIAL: "Partial",
  NOT_MET: "Not met",
};

export class ScoreSubmissionError extends Error {}

interface RatingInput {
  kpiId: number;
  kpiText: string;
  order: number;
  rating: Rating;
}

export async function submitWeeklyScore(params: {
  scorerId: number;
  targetUserId: number;
  ratings: RatingInput[];
  comment: string | null;
}): Promise<void> {
  const { scorerId, targetUserId, ratings, comment } = params;
  const isoWeek = currentIsoWeek();

  if (ratings.length === 0) {
    throw new ScoreSubmissionError("Rate at least one KPI.");
  }

  const existing = await prisma.weeklyScore.findUnique({
    where: { targetUserId_isoWeek: { targetUserId, isoWeek } },
  });
  if (existing && existing.status !== "REJECTED") {
    throw new ScoreSubmissionError("This week's score has already been submitted and can't be edited.");
  }

  const averagePercent =
    ratings.reduce((sum, r) => sum + RATING_PERCENT[r.rating], 0) / ratings.length;

  const chain = await getApprovalChain(scorerId);
  const status = chain.length === 0 ? "APPROVED" : "PENDING";
  const currentApproverId = chain.length === 0 ? null : chain[0].id;

  const itemsData = ratings.map((r) => ({
    kpiId: r.kpiId,
    kpiText: r.kpiText,
    rating: r.rating,
    order: r.order,
  }));
  const stepsData = chain.map((approver, index) => ({
    approverId: approver.id,
    stepOrder: index,
  }));

  await prisma.weeklyScore.upsert({
    where: { targetUserId_isoWeek: { targetUserId, isoWeek } },
    create: {
      targetUserId,
      scorerId,
      isoWeek,
      status,
      averagePercent,
      comment,
      currentApproverId,
      scoreItems: { create: itemsData },
      approvalSteps: { create: stepsData },
    },
    update: {
      scorerId,
      status,
      averagePercent,
      comment,
      currentApproverId,
      rejectionNote: null,
      rejectedById: null,
      rejectedAt: null,
      revision: { increment: 1 },
      scoreItems: { deleteMany: {}, create: itemsData },
      approvalSteps: { deleteMany: {}, create: stepsData },
    },
  });

  if (chain.length > 0) {
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { fullName: true },
    });
    await notify("SCORE_SUBMITTED", {
      userId: chain[0].id,
      to: chain[0].email,
      subject: `Score pending your approval — ${targetUser?.fullName ?? "a team member"}`,
      text: `${targetUser?.fullName ?? "A team member"}'s week ${isoWeek} score (${Math.round(
        averagePercent,
      )}%) is pending your approval in KPI Scorecard.`,
      link: "/approvals",
    });
  }
}
