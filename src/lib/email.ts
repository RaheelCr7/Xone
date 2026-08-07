import "server-only";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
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
 *   on. When SMTP isn't configured yet, this just logs what it would have
 *   sent, so every call site already works today and starts actually
 *   emailing the moment SMTP_HOST/PORT/USER/PASSWORD (+ optional
 *   SMTP_FROM) are set in .env.
 */
export async function notify(
  eventKey: NotificationEventKey,
  params: {
    userId?: number | null;
    to: string | null | undefined;
    subject: string;
    text: string;
    link?: string;
  },
): Promise<void> {
  if (params.userId) {
    try {
      await prisma.notification.create({
        data: {
          userId: params.userId,
          eventKey,
          title: params.subject,
          body: params.text,
          link: params.link,
        },
      });
    } catch (error) {
      console.error(`[notification:${eventKey}] failed to create in-app notification`, error);
    }
  }

  if (!params.to) return;

  try {
    if (!(await isEventEnabled(eventKey))) return;
  } catch (error) {
    console.error(`[email:${eventKey}] failed to check notification setting`, error);
    return;
  }

  const transport = getTransport();
  const from = process.env.SMTP_FROM || "KPI Scorecard <no-reply@example.com>";

  if (!transport) {
    console.log(`[email:${eventKey}] SMTP not configured — would send to ${params.to}: "${params.subject}"`);
    return;
  }

  try {
    await transport.sendMail({ from, to: params.to, subject: params.subject, text: params.text });
  } catch (error) {
    console.error(`[email:${eventKey}] failed to send to ${params.to}`, error);
  }
}
