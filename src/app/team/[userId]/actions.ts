"use server";


import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, hasCapability } from "@/lib/auth";
import { authorizeScoring } from "@/lib/performance/scoringOwnership";
import { getScoringTemplateForUser, resolveReviewPeriod, submitWeeklyScore, ScoreSubmissionError } from "@/lib/scoring";
import type { Rating } from "@/generated/prisma/client";

export async function submitScoreAction(formData: FormData) {
  const user = await requireUser();
  if (!hasCapability(user, "canViewPerformanceDetail")) {
    redirect(`/team?error=${encodeURIComponent("You do not have Performance permission.")}`);
  }
  const targetUserId = Number(formData.get("targetUserId"));

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target || !target.isActive) {
    redirect(`/team?error=${encodeURIComponent("That person is not available for scoring.")}`);
  }

  const reviewPeriod = await resolveReviewPeriod(new Date()).catch((error) => {
    redirect(`/team?error=${encodeURIComponent(error instanceof Error ? error.message : "No open review period.")}`);
  });
  const authorization = await authorizeScoring({ actorId: user.id, targetUserId, reviewPeriod });
  if (!authorization.allowed) redirect(`/team?error=${encodeURIComponent(authorization.message)}`);
  const template = await getScoringTemplateForUser(targetUserId, reviewPeriod.startDate).catch((error) => {
    redirect(`/team/${targetUserId}?error=${encodeURIComponent(error instanceof Error ? error.message : "No active KPI template.")}`);
  });

  const ratings = template.items.map((item) => {
    const value = formData.get(`kpi-${item.id}`);
    if (value !== "MET" && value !== "PARTIAL" && value !== "NOT_MET") {
      return null;
    }
    const evidenceText = String(formData.get(`evidence-${item.id}`) ?? "").trim();
    const evidenceLink = String(formData.get(`evidenceLink-${item.id}`) ?? "").trim();
    const evidence = [
      ...(evidenceText ? [{ sourceModule: "MANUAL", entityType: "TEXT", label: "Manager evidence", content: evidenceText }] : []),
      ...(evidenceLink ? [{ sourceModule: "REFERENCE", entityType: "LINK", label: evidenceLink, content: evidenceLink }] : []),
    ];
    return { kpiId: item.id, kpiText: item.text, order: item.order, rating: value as Rating, weight: item.weight, kpiType: item.type, evidence };
  });

  if (ratings.some((r) => r === null)) {
    redirect(`/team/${targetUserId}?error=${encodeURIComponent("Rate every KPI before submitting.")}`);
  }

  const comment = String(formData.get("comment") ?? "").trim() || null;
  const whatWentWell = String(formData.get("whatWentWell") ?? "").trim() || null;
  const improvementAreas = String(formData.get("improvementAreas") ?? "").trim() || null;
  const nextPeriodFocus = String(formData.get("nextPeriodFocus") ?? "").trim() || null;

  try {
    await submitWeeklyScore({
      scorerId: user.id,
      targetUserId,
      ratings: ratings as NonNullable<(typeof ratings)[number]>[],
      comment,
      reviewPeriodId: reviewPeriod.id,
      whatWentWell,
      improvementAreas,
      nextPeriodFocus,
    });
  } catch (error) {
    if (error instanceof ScoreSubmissionError) {
      redirect(`/team/${targetUserId}?error=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }

  redirect("/team");
}
