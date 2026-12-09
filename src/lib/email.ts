import { SCORING_ENABLED, isScoringEvent } from "@/lib/features";
import "server-only";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { renderEmailHtml } from "@/lib/emailTemplate";
import type { NotificationEventKey } from "@/lib/notificationEvents";

let cachedTransport: ReturnType<typeof nodemailer.createTransport> | null | undefined;

function getTransport() {
  if (cachedTransport !== undefined) return cachedTransport;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD) {
    cachedTransport = null;
    return cachedTransport;
  }

  cachedTransport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
  return cachedTransport;
}

async function isEventEnabled(eventKey: NotificationEventKey): Promise<boolean> {
  const setting = await prisma.notificationSetting.findUnique({ where: { eventKey } });
  // Absence of a row means the event has never been toggled — default on.
  return setting?.enabled ?? true;
}

/** All-or-nothing per Staff Role. Roleless (Super Admin) or role-less lookups fail open. */
async function isRoleNotificationsEnabled(userId: number | null | undefined): Promise<boolean> {
  if (!userId) return true;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: { select: { notificationsEnabled: true } } } });
  return user?.role?.notificationsEnabled ?? true;
}

/** Security/account emails are never muted or batched by personal preferences. */
export const ALWAYS_IMMEDIATE_EVENTS: readonly NotificationEventKey[] = ["PASSWORD_RESET", "USER_CREATED"];

/** Returns why a personal preference suppresses the immediate email, or null to send it now. */
async function personalPreferenceBlock(userId: number | null | undefined, eventKey: NotificationEventKey): Promise<"muted" | "digest" | null> {
  if (!userId || ALWAYS_IMMEDIATE_EVENTS.includes(eventKey)) return null;
  const [pref, user] = await Promise.all([
    prisma.notificationPreference.findUnique({ where: { userId_eventKey: { userId, eventKey } }, select: { emailEnabled: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { notificationDigest: true } }),
  ]);
  if (pref && !pref.emailEnabled) return "muted";
  if (user?.notificationDigest) return "digest";
  return null;
}

/**
 * Fire-and-forget notification. Never throws — a misconfigured or down mail
 * server (or a DB hiccup writing the in-app notification) should never
 * break the action that triggered it.
 *
 * Two independent channels:
 * - In-app `Notification` row (bell icon) — written whenever `userId` is
 *   given, regardless of the admin email toggle. It's a different channel
 *   with no spam cost, so it isn't gated the same way email is.
 * - Email — only sent when `to` is given AND the event's admin toggle is
 *   on AND the recipient's Staff Role has notifications enabled (roleless
 *   users, e.g. Super Admin, always pass this check). When SMTP isn't
 *   configured yet, this just logs what it would have sent, so every call
 *   site already works today and starts actually emailing the moment
 *   SMTP_HOST/PORT/USER/PASSWORD (+ optional SMTP_FROM) are set in .env.
 */
export async function notify(
  eventKey: NotificationEventKey,
  params: {
    userId?: number | null;
    to: string | null | undefined;
    subject: string;
    text: string;
    link?: string;
    idempotencyKey?: string;
  },
): Promise<void> {
  if (!SCORING_ENABLED && isScoringEvent(eventKey)) return;
  if (params.userId) {
    try {
      await prisma.notification.upsert({
        where: { idempotencyKey: params.idempotencyKey ?? `one-off:${crypto.randomUUID()}` },
        create: {
          userId: params.userId,
          eventKey,
          title: params.subject,
          body: params.text,
          link: params.link,
          idempotencyKey: params.idempotencyKey ?? null,
        },
        update: {},
      });
    } catch (error) {
      console.error(`[notification:${eventKey}] failed to create in-app notification`, error);
    }
  }

  if (!params.to) return;

  try {
    const [eventEnabled, roleEnabled] = await Promise.all([
      isEventEnabled(eventKey),
      isRoleNotificationsEnabled(params.userId),
    ]);
    if (!eventEnabled || !roleEnabled) return;
    if (await personalPreferenceBlock(params.userId, eventKey)) return;
  } catch (error) {
    console.error(`[email:${eventKey}] failed to check notification setting`, error);
    return;
  }

  const transport = getTransport();
  const from = process.env.SMTP_FROM || "XD Resource Portal <no-reply@example.com>";

  if (!transport) {
    console.log(`[email:${eventKey}] SMTP not configured — would send to ${params.to}: "${params.subject}"`);
    return;
  }

  try {
    const html = renderEmailHtml(eventKey, { subject: params.subject, text: params.text, link: params.link });
    await transport.sendMail({ from, to: params.to, subject: params.subject, text: params.text, html });
  } catch (error) {
    console.error(`[email:${eventKey}] failed to send to ${params.to}`, error);
  }
}
