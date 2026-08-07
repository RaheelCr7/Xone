import "server-only";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import { currentIsoWeek } from "@/lib/isoWeek";

const STALE_APPROVAL_DAYS = 3;
const STALE_CONCERN_DAYS = 3;

export interface ReminderSummary {
  unscoredTeamReminders: number;
  staleApprovalReminders: number;
  staleConcernReminders: number;
}

/**
 * Runs all three reminder sweeps once. Safe to call repeatedly — it's
 * idempotent in effect (re-notifies anyone still in a stale state, no
 * dedup bookkeeping needed since the underlying condition just keeps being
 * true until someone acts). Called either manually from /admin/settings or
 * from an external scheduler hitting /api/cron/reminders.
 */
export async function sendReminders(): Promise<ReminderSummary> {
  const isoWeek = currentIsoWeek();

  const managers = await prisma.user.findMany({
    where: { isActive: true, directReports: { some: { isActive: true } } },
    select: {
      id: true,
      email: true,
      directReports: { where: { isActive: true }, select: { id: true, fullName: true } },
    },
  });

  let unscoredTeamReminders = 0;
  for (const manager of managers) {
    const reportIds = manager.directReports.map((r) => r.id);
    const scoresThisWeek = await prisma.weeklyScore.findMany({
      where: { targetUserId: { in: reportIds }, isoWeek },
      select: { targetUserId: true, status: true },
    });
    const coveredIds = new Set(
      scoresThisWeek.filter((s) => s.status !== "REJECTED").map((s) => s.targetUserId),
    );
    const missing = manager.directReports.filter((r) => !coveredIds.has(r.id));
    if (missing.length === 0) continue;

    await notify("REMINDER_UNSCORED_TEAM", {
      userId: manager.id,
      to: manager.email,
      subject: `Reminder: ${missing.length} team member${missing.length > 1 ? "s" : ""} not yet scored this week`,
      text: `These direct reports still need a week ${isoWeek} score: ${missing
        .map((m) => m.fullName)
        .join(", ")}.`,
      link: "/team",
    });
    unscoredTeamReminders++;
  }

  const staleApprovalCutoff = new Date(Date.now() - STALE_APPROVAL_DAYS * 24 * 60 * 60 * 1000);
  const staleScores = await prisma.weeklyScore.findMany({
    where: { status: "PENDING", submittedAt: { lt: staleApprovalCutoff }, currentApproverId: { not: null } },
    include: { targetUser: true },
  });

  let staleApprovalReminders = 0;
  for (const score of staleScores) {
    if (!score.currentApproverId) continue;
    const approver = await prisma.user.findUnique({
      where: { id: score.currentApproverId },
      select: { id: true, email: true },
    });
    if (!approver) continue;

    await notify("REMINDER_STALE_APPROVAL", {
      userId: approver.id,
      to: approver.email,
      subject: `Reminder: ${score.targetUser.fullName}'s score is awaiting your approval`,
      text: `${score.targetUser.fullName}'s week ${score.isoWeek} score has been pending your approval for a few days.`,
      link: "/approvals",
    });
    staleApprovalReminders++;
  }

  const staleConcernCutoff = new Date(Date.now() - STALE_CONCERN_DAYS * 24 * 60 * 60 * 1000);
  const staleConcerns = await prisma.concern.findMany({
    where: { status: "OPEN", createdAt: { lt: staleConcernCutoff } },
    include: { raisedBy: true },
  });

  let staleConcernReminders = 0;
  for (const concern of staleConcerns) {
    const [manager, topOfHierarchyUsers] = await Promise.all([
      concern.raisedBy.reportsToId
        ? prisma.user.findUnique({
            where: { id: concern.raisedBy.reportsToId },
            select: { id: true, email: true },
          })
        : Promise.resolve(null),
      prisma.user.findMany({
        where: { isActive: true, role: { isTopOfHierarchy: true } },
        select: { id: true, email: true },
      }),
    ]);

    const recipients = new Map<number, string | null>();
    if (manager) recipients.set(manager.id, manager.email);
    for (const u of topOfHierarchyUsers) recipients.set(u.id, u.email);

    for (const [recipientId, email] of recipients) {
      await notify("REMINDER_STALE_CONCERN", {
        userId: recipientId,
        to: email,
        subject: `Reminder: concern from ${concern.raisedBy.fullName} still open`,
        text: `A concern raised by ${concern.raisedBy.fullName} on ${concern.createdAt.toLocaleDateString()} is still open and awaiting a response.`,
        link: "/concerns",
      });
      staleConcernReminders++;
    }
  }

  return { unscoredTeamReminders, staleApprovalReminders, staleConcernReminders };
}
