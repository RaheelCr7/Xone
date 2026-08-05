"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { submitWeeklyScore, ScoreSubmissionError } from "@/lib/scoring";
import type { Rating } from "@/generated/prisma/client";

export async function submitScoreAction(formData: FormData) {
  const user = await requireUser();
  const targetUserId = Number(formData.get("targetUserId"));

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target || !target.isActive || target.reportsToId !== user.id) {
    redirect(`/team?error=${encodeURIComponent("You can only score your own direct reports.")}`);
  }

  const kpis = await prisma.kpi.findMany({
    where: { designationId: target.designationId ?? undefined },
    orderBy: { order: "asc" },
  });

  const ratings = kpis.map((kpi) => {
    const value = formData.get(`kpi-${kpi.id}`);
    if (value !== "MET" && value !== "PARTIAL" && value !== "NOT_MET") {
      return null;
    }
    return { kpiId: kpi.id, kpiText: kpi.text, order: kpi.order, rating: value as Rating };
  });

  if (ratings.some((r) => r === null)) {
    redirect(`/team/${targetUserId}?error=${encodeURIComponent("Rate every KPI before submitting.")}`);
  }

  const comment = String(formData.get("comment") ?? "").trim() || null;

  try {
    await submitWeeklyScore({
      scorerId: user.id,
      targetUserId,
      ratings: ratings as NonNullable<(typeof ratings)[number]>[],
      comment,
    });
  } catch (error) {
    if (error instanceof ScoreSubmissionError) {
      redirect(`/team/${targetUserId}?error=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }

  redirect("/team");
}
