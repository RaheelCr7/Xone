import { SCORING_ENABLED } from "@/lib/features";
import "server-only";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import { getUnscoredWorkByOwner } from "@/lib/performance/scoringQueue";

const STALE_APPROVAL_DAYS = 3;
const STALE_CONCERN_DAYS = 3;
const DUE_SOON_HOURS = 48;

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
  if (!SCORING_ENABLED) return { unscoredTeamReminders: 0, staleApprovalReminders: 0, staleConcernReminders: 0 };
  const now = new Date();
  const reviewPeriod = await findCurrentReviewPeriod(now);

  let unscoredTeamReminders = 0;
  const scoringOpen = reviewPeriod && (reviewPeriod.status === "OPEN" || reviewPeriod.status === "SCORING");
  const deadline = reviewPeriod?.scoringDeadline ?? null;
  const pastDeadline = !deadline || now >= deadline;
  const dueSoon = !!deadline && now < deadline && deadline.getTime() - now.getTime() <= DUE_SOON_HOURS * 60 * 60 * 1000;
  if (reviewPeriod && scoringOpen && (pastDeadline || dueSoon)) {
    // F2: the reminder goes to the dynamic scoring owner (Team Lead for one project, Head of Delivery for a
    // shared resource, or the stored owner of a review sent back), never to a generic manager.
    // One message per owner (grouped names). Before the deadline it is a heads-up with its own idempotency key.
    for (const owner of await getUnscoredWorkByOwner(reviewPeriod)) {
      const count = owner.fullNames.length;
      const people = `${count} ${count > 1 ? "people" : "person"}`;
      await notify("REMINDER_UNSCORED_TEAM", {
        userId: owner.ownerId,
        to: owner.email,
        subject: dueSoon
          ? `Scoring due soon: ${people} still to score for ${reviewPeriod.label}`
          : `Reminder: ${people} not yet scored for ${reviewPeriod.label}`,
        text: dueSoon
          ? `Scoring for ${reviewPeriod.label} closes on ${deadline!.toLocaleDateString()}. You still need to score: ${owner.fullNames.join(", ")}.`
          : `You own the ${reviewPeriod.label} score for: ${owner.fullNames.join(", ")}.`,
        link: "/team",
        idempotencyKey: `reminder:unscored:${reviewPeriod.id}:${owner.ownerId}:${deadline?.toISOString().slice(0, 10) ?? "open"}${dueSoon ? ":soon" : ""}`,
      });
      unscoredTeamReminders++;
    }
  }

  const staleApprovalCutoff = new Date(Date.now() - STALE_APPROVAL_DAYS * 24 * 60 * 60 * 1000);
  const staleScores = await prisma.weeklyScore.findMany({
    where: { status: "PENDING", submittedAt: { lt: staleApprovalCutoff }, currentApproverId: { not: null } },
    include: { targetUser: true, reviewPeriod: true },
  });

  // One lookup for every approver instead of one query per stale score.
  const approverIds = [...new Set(staleScores.map((score) => score.currentApproverId).filter((id): id is number => id !== null))];
  const approvers = new Map(
    (await prisma.user.findMany({ where: { id: { in: approverIds } }, select: { id: true, email: true } })).map((approver) => [approver.id, approver]),
  );

  let staleApprovalReminders = 0;
  for (const score of staleScores) {
    if (!score.currentApproverId) continue;
    const approver = approvers.get(score.currentApproverId);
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
