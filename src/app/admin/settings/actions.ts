"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";
import { sendReminders } from "@/lib/reminders";

function fail(message: string): never {
  redirect(`/admin/settings?error=${encodeURIComponent(message)}`);
}

export async function updateScoringPolicyAction(formData: FormData) {
  await requireAdmin();

  const dangerThresholdPercent = Number(formData.get("dangerThresholdPercent"));
  const dangerConsecutiveWeeks = Number(formData.get("dangerConsecutiveWeeks"));

  if (!Number.isFinite(dangerThresholdPercent) || dangerThresholdPercent < 0 || dangerThresholdPercent > 100) {
    fail("Threshold must be a percentage between 0 and 100.");
  }
  if (!Number.isInteger(dangerConsecutiveWeeks) || dangerConsecutiveWeeks < 1) {
    fail("Consecutive weeks must be a whole number of at least 1.");
  }

  await prisma.scoringPolicy.upsert({
    where: { id: 1 },
    create: { id: 1, dangerThresholdPercent, dangerConsecutiveWeeks },
    update: { dangerThresholdPercent, dangerConsecutiveWeeks },
  });

  revalidatePath("/admin/settings");
  redirect("/admin/settings?saved=1");
}

export async function runRemindersAction() {
  await requireAdmin();

  const summary = await sendReminders();
  const total =
    summary.unscoredTeamReminders + summary.staleApprovalReminders + summary.staleConcernReminders;

  revalidatePath("/admin/settings");
  redirect(
    `/admin/settings?remindersSent=${total}&unscored=${summary.unscoredTeamReminders}&staleApprovals=${summary.staleApprovalReminders}&staleConcerns=${summary.staleConcernReminders}`,
  );
}

export async function updateNotificationSettingsAction(formData: FormData) {
  await requireAdmin();

  await Promise.all(
    NOTIFICATION_EVENTS.map((event) => {
      const enabled = formData.get(event.key) === "on";
      return prisma.notificationSetting.upsert({
        where: { eventKey: event.key },
        create: { eventKey: event.key, enabled },
        update: { enabled },
      });
    }),
  );

  revalidatePath("/admin/settings");
  redirect("/admin/settings?saved=1");
}
