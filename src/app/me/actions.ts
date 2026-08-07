"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function acknowledgeScoreAction(formData: FormData) {
  const user = await requireUser();
  const weeklyScoreId = Number(formData.get("weeklyScoreId"));

  const score = await prisma.weeklyScore.findUnique({ where: { id: weeklyScoreId } });
  if (!score || score.targetUserId !== user.id || score.status !== "APPROVED") {
    redirect("/me?error=" + encodeURIComponent("That score can't be acknowledged right now."));
  }

  await prisma.weeklyScore.update({
    where: { id: weeklyScoreId },
    data: { acknowledgedAt: new Date(), acknowledgedById: user.id },
  });

  revalidatePath("/me");
  redirect("/me");
}
