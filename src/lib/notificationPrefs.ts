import { SCORING_ENABLED, isScoringEvent } from "@/lib/features";
import "server-only";
import { prisma } from "@/lib/prisma";
import { NOTIFICATION_EVENTS, type NotificationEventKey } from "@/lib/notificationEvents";
import { ALWAYS_IMMEDIATE_EVENTS } from "@/lib/email";

export interface PreferenceRow {
  key: NotificationEventKey;
  label: string;
  description: string;
  emailEnabled: boolean;
}

/** Events the person may mute: everything except account-security mail. */
function isMutable(key: NotificationEventKey): boolean {
  return !ALWAYS_IMMEDIATE_EVENTS.includes(key);
}

export async function getNotificationPreferences(userId: number): Promise<{ digest: boolean; rows: PreferenceRow[] }> {
  const [prefs, user] = await Promise.all([
    prisma.notificationPreference.findMany({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { notificationDigest: true } }),
  ]);
  const byKey = new Map(prefs.map((pref) => [pref.eventKey, pref.emailEnabled]));
  return {
    digest: user?.notificationDigest ?? false,
    rows: NOTIFICATION_EVENTS.filter((event) => isMutable(event.key) && (SCORING_ENABLED || !isScoringEvent(event.key))).map((event) => ({
      key: event.key,
      label: event.label,
      description: event.description,
      emailEnabled: byKey.get(event.key) ?? true,
    })),
  };
}

/** Saves the person's own choices. `enabledKeys` are the events left ticked; unticked ones are muted. */
export async function saveNotificationPreferences(userId: number, enabledKeys: string[], digest: boolean): Promise<void> {
  const enabled = new Set(enabledKeys);
  const mutable = NOTIFICATION_EVENTS.filter((event) => isMutable(event.key) && (SCORING_ENABLED || !isScoringEvent(event.key)));
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { notificationDigest: digest } }),
    ...mutable.map((event) =>
      prisma.notificationPreference.upsert({
        where: { userId_eventKey: { userId, eventKey: event.key } },
        create: { userId, eventKey: event.key, emailEnabled: enabled.has(event.key) },
        update: { emailEnabled: enabled.has(event.key) },
      }),
    ),
  ]);
}
