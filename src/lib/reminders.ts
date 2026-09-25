import "server-only";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import { getUnscoredWorkByOwner } from "@/lib/performance/scoringQueue";

const STALE_APPROVAL_DAYS = 3;
const STALE_CONCERN_DAYS = 3;

export interface ReminderSummary {
  unscoredTeamReminders: number;
  staleApprovalReminders: number;
  staleConcernReminders: number;
}

/**
 * Runs all three reminder sweeps once. Stable notification keys prevent
 * duplicate in-app rows when a scheduler retries the same period.
 */
export async function sendReminders(): Promise<ReminderSummary> {
  const now = new Date();
  const reviewPeriod = await findCurrentReviewPeriod(now);

  let unscoredTeamReminders = 0;
  if (reviewPeriod && (reviewPeriod.status === "OPEN" || reviewPeriod.status === "SCORING") && (!reviewPeriod.scoringDeadline || now >= reviewPeriod.scoringDeadline)) {
    // F2: the reminder goes to the dynamic scoring owner (Team Lead for one project, Head of Delivery for a
    // shared resource, or the stored owner of a review sent back), never to a generic manager.
    for (const owner of await getUnscoredWorkByOwner(reviewPeriod)) {
      await notify("REMINDER_UNSCORED_TEAM", {
        userId: owner.ownerId,
        to: owner.email,
        subject: `Reminder: ${owner.fullNames.length} ${owner.fullNames.length > 1 ? "people" : "person"} not yet scored for ${reviewPeriod.label}`,
        text: `You own the ${reviewPeriod.label} score for: ${owner.fullNames.join(", ")}.`,
        link: "/team",
        idempotencyKey: `reminder:unscored:${reviewPeriod.id}:${owner.ownerId}:${reviewPeriod.scoringDeadline?.toISOString().slice(0, 10) ?? "open"}`,
      });
      unscoredTeamReminders++;
    }
  }

  const staleApprovalCutoff = new Date(Date.now() - STALE_APPROVAL_DAYS * 24 * 60 * 60 * 1000);
  const staleScores = await prisma.weeklyScore.findMany({
    where: { status: "PENDING", submittedAt: { lt: staleApprovalCutoff }, currentApproverId: { not: null } },
    include: { targetUser: true, reviewPeriod: true },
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
      text: `${score.targetUser.fullName}'s ${scorePeriodLabel(score)} score has been pending your approval for a few days.`,
      link: "/approvals",
      idempotencyKey: `reminder:approval:${score.id}:${approver.id}:${score.reviewPeriod?.approvalDeadline?.toISOString().slice(0, 10) ?? "none"}`,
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
        subject: `Reminder: request from ${concern.raisedBy.fullName} still open`,
        text: `A request raised by ${concern.raisedBy.fullName} on ${concern.createdAt.toLocaleDateString()} is still open and awaiting a response.`,
        link: "/concerns",
        idempotencyKey: `reminder:concern:${concern.id}:${recipientId}:${staleConcernCutoff.toISOString().slice(0, 10)}`,
      });
      staleConcernReminders++;
    }
  }

  return { unscoredTeamReminders, staleApprovalReminders, staleConcernReminders };
}
