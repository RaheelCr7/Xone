"use server";
import { SCORING_ENABLED, isScoringEvent } from "@/lib/features";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";
import { sendReminders } from "@/lib/reminders";
import { writeOperationalAudit } from "@/lib/auditLog";

function fail(message: string): never {
  redirect(`/admin/settings?error=${encodeURIComponent(message)}`);
}

export async function updateScoringPolicyAction(formData: FormData) {
  if (!SCORING_ENABLED) fail("Scoring is currently hidden.");
  const actor = await requireCapability("canManageSettings");

  const dangerThresholdPercent = Number(formData.get("dangerThresholdPercent"));
  const dangerConsecutiveWeeks = Number(formData.get("dangerConsecutiveWeeks"));
  const defaultReviewFrequency = String(formData.get("defaultReviewFrequency"));

  if (!Number.isFinite(dangerThresholdPercent) || dangerThresholdPercent < 0 || dangerThresholdPercent > 100) {
    fail("Threshold must be a percentage between 0 and 100.");
  }
  if (!Number.isInteger(dangerConsecutiveWeeks) || dangerConsecutiveWeeks < 1) {
    fail("Consecutive weeks must be a whole number of at least 1.");
  }
  if (!["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL"].includes(defaultReviewFrequency)) {
    fail("Invalid default scoring cadence.");
  }
  const frequency = defaultReviewFrequency as "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL";

  await prisma.$transaction(async (tx) => {
    await tx.scoringPolicy.upsert({
      where: { id: 1 },
      create: { id: 1, dangerThresholdPercent, dangerConsecutiveWeeks, defaultReviewFrequency: frequency },
      update: { dangerThresholdPercent, dangerConsecutiveWeeks, defaultReviewFrequency: frequency },
    });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "WARNING_POLICY_UPDATED", details: `Warning threshold ${dangerThresholdPercent}%, ${dangerConsecutiveWeeks} periods, default scoring cadence ${frequency}.` });
  });

  revalidatePath("/admin/settings");
  redirect("/admin/settings?saved=1");
}

export async function runRemindersAction() {
  await requireCapability("canManageSettings");

  const summary = await sendReminders();
  const total =
    summary.unscoredTeamReminders + summary.staleApprovalReminders + summary.staleConcernReminders;

  revalidatePath("/admin/settings");
  redirect(
    `/admin/settings?remindersSent=${total}&unscored=${summary.unscoredTeamReminders}&staleApprovals=${summary.staleApprovalReminders}&staleConcerns=${summary.staleConcernReminders}`,
  );
}

export async function updateNotificationSettingsAction(formData: FormData) {
  const actor = await requireCapability("canManageSettings");

  await prisma.$transaction(async (tx) => {
    await Promise.all(NOTIFICATION_EVENTS.filter(event => SCORING_ENABLED || !isScoringEvent(event.key)).map((event) => {
      const enabled = formData.get(event.key) === "on";
      return tx.notificationSetting.upsert({
        where: { eventKey: event.key },
        create: { eventKey: event.key, enabled },
        update: { enabled },
      });
    }));
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "NOTIFICATION_SETTINGS_UPDATED", details: "Updated notification event settings." });
  });

  revalidatePath("/admin/settings");
  redirect("/admin/settings?saved=1");
}
