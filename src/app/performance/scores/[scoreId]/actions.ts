"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { overrideScore, ScoreOverrideError } from "@/lib/performance/scoreOverride";
import type { Rating } from "@/generated/prisma/client";

export async function overrideScoreAction(formData: FormData) {
   const actor = await requireCapability("canManagePerformance");
   const weeklyScoreId = Number(formData.get("weeklyScoreId"));
   const base = `/performance/scores/${weeklyScoreId}`;

   const ratings: { templateItemId: number; rating: Rating }[] = [];
   for (const [key, value] of formData.entries()) {
      if (!key.startsWith("kpi-")) continue;
      if (value !== "MET" && value !== "PARTIAL" && value !== "NOT_MET") continue;
      ratings.push({ templateItemId: Number(key.slice(4)), rating: value });
   }
   const commentField = formData.get("comment");
   try {
      await overrideScore(actor, {
         weeklyScoreId,
         ratings,
         comment: commentField === null ? undefined : String(commentField),
         reason: String(formData.get("reason") ?? ""),
      });
   } catch (error) {
      if (error instanceof ScoreOverrideError) redirect(`${base}?error=${encodeURIComponent(error.message)}`);
      throw error;
   }
   revalidatePath(base);
   revalidatePath("/performance/scores");
   redirect(`${base}?overridden=1`);
}
