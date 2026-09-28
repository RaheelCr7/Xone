import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Toggle from "@/components/ui/Toggle";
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

  const smtpConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER && process.env.SMTP_PASSWORD,
  );

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Settings</h1>
      <p className="mt-1 text-sm text-slate-500">
        Scoring policy and email notification preferences for the whole organization.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {saved && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Settings saved.
        </div>
      )}
      {remindersSent && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Sent {remindersSent} reminder{remindersSent === "1" ? "" : "s"} — {unscored} unscored-team,{" "}
          {staleApprovals} stale-approval, {staleConcerns} stale-request.
        </div>
      )}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Scoring policy</h2>
        <p className="mt-1 text-xs text-slate-400">
          A person is flagged for review when their most recent approved scores stay below the
          threshold for this many consecutive weeks (only applies to roles with the warning policy
          enabled). The default scoring cadence pre-fills the review-period type when an admin
          creates a new one on the Staff Roles &amp; KPIs page — it can still be overridden per period.
        </p>
        <Card className="mt-3">
          <form action={updateScoringPolicyAction} className="flex flex-wrap items-end gap-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Threshold (%)</span>
              <input
                name="dangerThresholdPercent"
                type="number"
                min={0}
                max={100}
                step={1}
                defaultValue={policy.dangerThresholdPercent}
                required
                className="mt-1 block w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Consecutive weeks</span>
              <input
                name="dangerConsecutiveWeeks"
                type="number"
                min={1}
                step={1}
                defaultValue={policy.dangerConsecutiveWeeks}
                required
                className="mt-1 block w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Default scoring cadence</span>
              <select
                name="defaultReviewFrequency"
                defaultValue={policy.defaultReviewFrequency}
                className="mt-1 block w-40 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
              </select>
            </label>
            <Button type="submit">Save</Button>
          </form>
        </Card>
      </section>

      <section className="mt-8">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[#16213e]">Email notifications</h2>
          {smtpConfigured ? (
            <Badge variant="success">SMTP configured</Badge>
          ) : (
            <Badge variant="warning">SMTP not configured — emails will only be logged</Badge>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Turn events on or off for everyone. A user only ever gets an email if they have an email
          address on file.
        </p>
        <Card className="mt-3">
          <form action={updateNotificationSettingsAction} className="space-y-3">
            {NOTIFICATION_EVENTS.map((event) => (
              <Toggle
                key={event.key}
                name={event.key}
                defaultChecked={enabledByKey.get(event.key) ?? true}
                label={
                  <span>
                    <span className="block text-sm font-medium text-[#16213e]">{event.label}</span>
                    <span className="block text-xs text-slate-400">{event.description}</span>
                  </span>
                }
              />
            ))}
            <Button type="submit" className="mt-2">
              Save
            </Button>
          </form>
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-[#16213e]">Reminders</h2>
        <p className="mt-1 text-xs text-slate-400">
          Nudges managers with unscored team members, approvers sitting on a pending score for 3+
          days, and managers/leadership with a request open for 3+ days. Runs automatically once a
          day via Vercel Cron (see <code className="rounded bg-slate-100 px-1 py-0.5">crons</code>{" "}
          in vercel.json) — or trigger it manually here any time. An external scheduler can also hit{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">POST /api/cron/reminders</code> with an{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">x-cron-secret</code> header set to{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">CRON_SECRET</code>.
        </p>
        <Card className="mt-3">
          <form action={runRemindersAction}>
            <Button type="submit" variant="secondary">
              Send reminders now
            </Button>
          </form>
        </Card>
      </section>
    </div>
  );
}
