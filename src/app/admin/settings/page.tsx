import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";
import AdminSettingsManager from "@/components/AdminSettingsManager";
import { runRemindersAction, updateNotificationSettingsAction, updateScoringPolicyAction } from "./actions";

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    saved?: string;
    remindersSent?: string;
    unscored?: string;
    staleApprovals?: string;
    staleConcerns?: string;
  }>;
}) {
  await requireCapability("canManageSettings");
  const { error, saved, remindersSent, unscored, staleApprovals, staleConcerns } = await searchParams;

  const [policy, notificationSettings] = await Promise.all([
    getScoringPolicy(),
    prisma.notificationSetting.findMany(),
  ]);
  const enabledByKey = new Map(notificationSettings.map((s) => [s.eventKey, s.enabled]));
  const enabledEvents = NOTIFICATION_EVENTS.filter((e) => enabledByKey.get(e.key) ?? true).map((e) => e.key);

  const smtpConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER && process.env.SMTP_PASSWORD,
  );

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Settings</h1>
      <p className="mt-1 text-sm text-slate-500">
        Company-wide email and notification settings. Each section saves on its own.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {saved && (
        <div data-testid="saved-banner" className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Settings saved.
        </div>
      )}
      {remindersSent && (
        <div data-testid="reminders-banner" className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Sent {remindersSent} reminder{remindersSent === "1" ? "" : "s"}: {unscored} unscored team,{" "}
          {staleApprovals} stale approval, {staleConcerns} stale request.
        </div>
      )}

      <AdminSettingsManager
        policy={policy}
        enabledEvents={enabledEvents}
        smtpConfigured={smtpConfigured}
        policyAction={updateScoringPolicyAction}
        notificationsAction={updateNotificationSettingsAction}
        remindersAction={runRemindersAction}
      />
    </div>
  );
}
