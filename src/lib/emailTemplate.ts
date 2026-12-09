import { NOTIFICATION_EVENTS, type NotificationEventKey } from "@/lib/notificationEvents";

const APP_URL = process.env.APP_URL || "https://kpi-scorecard-rho.vercel.app";

const EVENT_LABEL: Record<NotificationEventKey, string> = Object.fromEntries(
  NOTIFICATION_EVENTS.map((e) => [e.key, e.label]),
) as Record<NotificationEventKey, string>;

/** Small color cue on the eyebrow tag — keyword-based so new event keys don't need an entry added here. */
function accentFor(eventKey: NotificationEventKey): { bg: string; fg: string } {
  if (eventKey.includes("APPROVED") || eventKey.includes("RESOLVED")) return { bg: "#dcfce7", fg: "#15803d" };
  if (eventKey.includes("REJECTED") || eventKey.includes("SUSPENDED")) return { bg: "#fef3c7", fg: "#b45309" };
  if (eventKey.includes("REMINDER")) return { bg: "#e0f2fe", fg: "#0369a1" };
  return { bg: "#f1f5f9", fg: "#475569" };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function textToParagraphs(text: string): string {
  return text
    .split(/\n\n+/)
    .filter((p) => p.trim().length > 0)
    .map(
      (para) =>
        `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(para).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
}

/**
 * Renders a branded HTML email for any notification event — table-based
 * layout with inline styles throughout (required for consistent rendering
 * across email clients, Outlook especially; no <style> blocks or external
 * CSS). All user-supplied content is HTML-escaped before interpolation
 * since `text` often embeds free-text fields (comments, rejection notes).
 */
export function renderEmailHtml(
  eventKey: NotificationEventKey,
  { subject, text, link }: { subject: string; text: string; link?: string },
): string {
  const accent = accentFor(eventKey);
  const eyebrow = EVENT_LABEL[eventKey];
  const bodyHtml = textToParagraphs(text);
  const fullLink = link ? (link.startsWith("http") ? link : `${APP_URL}${link}`) : null;

  const ctaHtml = fullLink
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:6px;">
        <tr>
          <td style="border-radius:9999px;background-color:#087b91;">
            <a href="${fullLink}" style="display:inline-block;padding:12px 28px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:9999px;">Open in the XD Resource Portal &rarr;</a>
          </td>
        </tr>
      </table>`
    : "";

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body style="margin:0;padding:0;background-color:#eef1f7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#eef1f7;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 2px 24px rgba(15,23,42,0.08);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <tr>
              <td style="background-color:#087b91;background-image:linear-gradient(100deg,#16a9dd,#10b69a);padding:22px 32px;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="width:30px;height:30px;background-color:rgba(255,255,255,0.22);border-radius:8px;text-align:center;">
                      <span style="font-size:13px;font-weight:700;color:#ffffff;line-height:30px;letter-spacing:0.02em;">XD</span>
                    </td>
                    <td style="padding-left:10px;font-size:16px;font-weight:700;color:#ffffff;">XD Resource Portal</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 32px 8px;">
                <span style="display:inline-block;padding:4px 12px;border-radius:9999px;background-color:${accent.bg};color:${accent.fg};font-size:11px;font-weight:600;letter-spacing:0.02em;text-transform:uppercase;">${escapeHtml(eyebrow)}</span>
                <h1 style="margin:14px 0 16px;font-size:19px;font-weight:700;color:#061b27;line-height:1.35;">${escapeHtml(subject)}</h1>
                ${bodyHtml}
                ${ctaHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#f8fafc;border-top:1px solid #eef1f7;">
                <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.5;">Automated notification from the XD Resource Portal by Xpert Digital. If you weren't expecting this, contact your admin.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
