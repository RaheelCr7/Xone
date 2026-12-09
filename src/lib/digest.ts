import { SCORING_ENABLED, SCORING_NOTIFICATION_EVENTS } from "@/lib/features";
import "server-only";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { ALWAYS_IMMEDIATE_EVENTS } from "@/lib/email";
import { renderEmailHtml } from "@/lib/emailTemplate";

const DIGEST_DAYS = 7;
const MAX_LINES = 40;

export interface DigestSummary {
  recipients: number;
  emailsSent: number;
  skippedMuted: number;
}

/**
 * Weekly email for people who chose "one summary instead of individual emails". Built from their in-app
 * notifications of the last 7 days (excluding muted events and security mail, which is sent immediately).
 */
export async function sendWeeklyDigests(now = new Date()): Promise<DigestSummary> {
  const since = new Date(now.getTime() - DIGEST_DAYS * 24 * 60 * 60 * 1000);
  const users = await prisma.user.findMany({
    where: { isActive: true, notificationDigest: true, email: { not: null } },
    select: { id: true, email: true, fullName: true, role: { select: { notificationsEnabled: true } } },
  });
  const settings = await prisma.notificationSetting.findMany({ where: { enabled: false }, select: { eventKey: true } });
  const globallyOff = new Set(settings.map((setting) => setting.eventKey));
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env;
  const transport = SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASSWORD
    ? nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT), secure: Number(SMTP_PORT) === 465, auth: { user: SMTP_USER, pass: SMTP_PASSWORD } })
    : null;
  const from = process.env.SMTP_FROM || "XD Resource Portal <no-reply@example.com>";

  const summary: DigestSummary = { recipients: 0, emailsSent: 0, skippedMuted: 0 };
  for (const user of users) {
    if (user.role && !user.role.notificationsEnabled) { summary.skippedMuted++; continue; }
    const [items, muted] = await Promise.all([
      prisma.notification.findMany({
        where: {
          userId: user.id, createdAt: { gte: since, lt: now }, eventKey: { notIn: [...ALWAYS_IMMEDIATE_EVENTS, ...globallyOff, ...(!SCORING_ENABLED ? SCORING_NOTIFICATION_EVENTS : [])] } },
        orderBy: { createdAt: "desc" },
        select: { eventKey: true, title: true, createdAt: true },
      }),
      prisma.notificationPreference.findMany({ where: { userId: user.id, emailEnabled: false }, select: { eventKey: true } }),
    ]);
    const mutedKeys = new Set(muted.map((pref) => pref.eventKey));
    const relevant = items.filter((item) => !mutedKeys.has(item.eventKey));
    if (relevant.length === 0) continue;
    summary.recipients++;

    const lines = relevant.slice(0, MAX_LINES).map((item) => `- ${item.title}`);
    if (relevant.length > MAX_LINES) lines.push(`…and ${relevant.length - MAX_LINES} more in the XD Resource Portal.`);
    const subject = `Your XD Resource Portal weekly summary: ${relevant.length} update${relevant.length > 1 ? "s" : ""}`;
    const text = `Here is what happened for you in the last ${DIGEST_DAYS} days:\n\n${lines.join("\n")}`;
    if (!transport) {
      console.log(`[digest] SMTP not configured — would send to ${user.email}: "${subject}"`);
      continue;
    }
    try {
      await transport.sendMail({
        from, to: user.email!, subject, text,
        html: renderEmailHtml("REMINDER_UNSCORED_TEAM", { subject, text, link: "/home" }),
      });
      summary.emailsSent++;
    } catch (error) {
      console.error(`[digest] failed to send to ${user.email}`, error);
    }
  }
  return summary;
}
