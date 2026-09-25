"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";

export async function acknowledgeScoreAction(formData: FormData) {
  const user = await requireUser();
  const weeklyScoreId = Number(formData.get("weeklyScoreId"));
  const employeeComment = String(formData.get("employeeComment") ?? "").trim() || null;

  const score = await prisma.weeklyScore.findUnique({ where: { id: weeklyScoreId } });
  if (!score || score.targetUserId !== user.id || score.status !== "APPROVED") {
    redirect("/me?error=" + encodeURIComponent("That score can't be acknowledged right now."));
  }

  const acknowledged = await prisma.$transaction(async (tx) => {
    const result = await tx.weeklyScore.updateMany({
      where: { id: weeklyScoreId, targetUserId: user.id, status: "APPROVED", acknowledgedAt: null },
      data: { acknowledgedAt: new Date(), acknowledgedById: user.id, employeeComment },
    });
    if (result.count === 1) await writeOperationalAudit(tx, { category: "USER", actorId: user.id, targetUserId: user.id, action: "SCORE_ACKNOWLEDGED", details: `Acknowledged approved score #${weeklyScoreId}.` });
    return result;
  });
  if (acknowledged.count !== 1) redirect("/me?error=" + encodeURIComponent("That score was already acknowledged or changed."));

  revalidatePath("/me");
  redirect("/me");
}
