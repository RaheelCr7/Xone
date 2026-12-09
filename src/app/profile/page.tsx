import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import type { ReactNode } from "react";
import { requireUser, canViewStaffLevel } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import { PasswordField } from "@/components/LoginFields";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordPolicy";
import { changePasswordAction, saveNotificationPreferencesAction, signOutEverywhereAction, updateProfileAction } from "./actions";
import { getNotificationPreferences } from "@/lib/notificationPrefs";
import { accountLabel } from "@/lib/accountLabel";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; prefs?: string; security?: string }>;
}) {
  const currentUser = await requireUser();
  const showLevel = canViewStaffLevel(currentUser);
  const { error, saved, prefs, security } = await searchParams;
  const preferences = await getNotificationPreferences(currentUser.id);

  const user = await withAutomaticRelations(await prisma.user.findUniqueOrThrow({
    where: { id: currentUser.id },
    include: { role: true, reportsTo: true },
  }));

  const imageUrl = user.profileImageMimeType ? `/profile/image/${user.id}` : undefined;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-2xl font-bold text-ink">Personal details</h1>
      <p className="mt-1 text-sm text-slate-500">
        Manage your profile picture and contact details. Job title and reporting line are set by
        your admin.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {saved && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Profile updated.
        </div>
      )}

      <Card className="mt-6">
        <form action={updateProfileAction} className="space-y-6">
          <div className="flex items-center gap-4">
            <Avatar name={user.fullName} size={72} imageUrl={imageUrl} />
            <label className="block">
              <span className="text-sm font-medium text-slate-600">Profile picture</span>
              <input
                type="file"
                name="image"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="mt-1 block text-sm text-slate-500 file:mr-3 file:rounded-full file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
              />
              <span className="mt-1 block text-xs text-slate-400">JPEG, PNG, GIF, or WebP — 5MB max.</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ReadOnlyField label="Username" value={user.username} />
            <ReadOnlyField
              label="Job title"
              value={user.jobTitle ?? <Badge variant="neutral">{accountLabel(user)}</Badge>}
            />
            {showLevel && (
              <ReadOnlyField
                label="Level (admin-only)"
                value={<Badge variant="neutral">{accountLabel(user)}</Badge>}
              />
            )}
            <EditField label="Full name" name="fullName" defaultValue={user.fullName} required />
            <ReadOnlyField label="Reporting to" value={user.reportsTo?.fullName ?? "—"} />
            <EditField label="Email address" name="email" type="email" defaultValue={user.email ?? ""} />
            <EditField
              label="Phone number"
              name="phoneNumber"
              type="tel"
              defaultValue={user.phoneNumber ?? ""}
            />
          </div>

          <Button type="submit">Save changes</Button>
        </form>
      </Card>

      <Card className="mt-6">
        <div data-testid="notification-prefs"></div>
        <h2 className="text-lg font-semibold text-ink">Email notifications</h2>
        <p className="mt-1 text-sm text-slate-500">
          Choose which events email you. You still see every update in the bell inside the XD Resource Portal, and account-security emails are always sent.
        </p>
        {prefs === "saved" && (
          <div className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Notification preferences saved.</div>
        )}
        <form action={saveNotificationPreferencesAction} className="mt-4 space-y-3">
          <label className="flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <input type="checkbox" name="digest" defaultChecked={preferences.digest} className="mt-1" data-testid="pref-digest" />
            <span>
              <span className="font-medium text-slate-700">Send me one weekly summary instead of individual emails</span>
              <span className="block text-xs text-slate-500">Arrives Monday morning with the last 7 days of updates.</span>
            </span>
          </label>
          <ul className="divide-y divide-slate-100">
            {preferences.rows.map((row) => (
              <li key={row.key}>
                <label className="flex items-start gap-3 py-2 text-sm">
                  <input type="checkbox" name="event" value={row.key} defaultChecked={row.emailEnabled} className="mt-1" data-testid={`pref-${row.key}`} />
                  <span>
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <span className="block text-xs text-slate-500">{row.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <Button type="submit">Save notification preferences</Button>
        </form>
      </Card>

      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-ink">Security</h2>
        <p className="mt-1 text-sm text-slate-500">
          Changing your password or signing out everywhere ends your sessions on every other device, including the IT Service Desk.
        </p>
        {security === "password" && (
          <div className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Password changed. Your other sessions have been signed out.</div>
        )}
        <form action={changePasswordAction} className="mt-4 grid gap-4 sm:max-w-md">
          <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" required />
          <PasswordField label="New password" name="newPassword" autoComplete="new-password" placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} required minLength={MIN_PASSWORD_LENGTH} />
          <PasswordField label="Confirm new password" name="confirmPassword" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} />
          <div>
            <Button type="submit">Change password</Button>
          </div>
        </form>
        <form action={signOutEverywhereAction} className="mt-6 border-t border-slate-100 pt-4">
          <Button type="submit" variant="secondary">Sign out everywhere</Button>
          <span className="ml-3 text-xs text-slate-500">Use this if you left yourself signed in on a shared computer.</span>
        </form>
      </Card>
    </div>
  );
}

function ReadOnlyField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <div className="mt-1 flex min-h-[38px] items-center rounded-xl border border-slate-100 bg-slate-50 px-3 py-1.5 text-sm text-slate-500">
        {value}
      </div>
    </div>
  );
}

function EditField({
  label,
  name,
  type = "text",
  defaultValue,
  required,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-sky-400 focus:outline-none"
      />
    </label>
  );
}
