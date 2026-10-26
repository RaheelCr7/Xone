import "server-only";
import { DomainError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getApprovalChain } from "@/lib/hierarchy";
import { isoWeekOf } from "@/lib/isoWeek";
import { notify } from "@/lib/email";
import { writeOperationalAudit } from "@/lib/auditLog";
import { computeWeightedAverage } from "@/lib/scoreMath";
import { resolveScoringOwnership } from "@/lib/performance/scoringOwnership";
import type { KpiTemplateItem, KpiType, Rating, ReviewFrequency, ReviewPeriod, ReviewPeriodStatus } from "@/generated/prisma/client";
import type { Prisma } from "@/generated/prisma/client";

export { RATING_PERCENT, RATING_LABEL } from "@/lib/scoreMath";

export class ScoreSubmissionError extends DomainError {
   constructor(message: string) { super(message, "SCORE_SUBMISSION"); }
}

interface RatingInput {
  kpiId: number;
  kpiText: string;
  order: number;
  rating: Rating;
  weight: number;
  kpiType?: "MANUAL" | "HYBRID" | "SYSTEM";
  evidence?: Array<{ sourceModule: string; entityType: string; entityId?: number | null; label: string; content?: string | null }>;
}

export class ReviewWorkflowError extends DomainError {
   constructor(message: string) { super(message, "REVIEW_WORKFLOW"); }
}

export function appendRevisionHistory(previous: string | null, revision: Record<string, unknown>): string {
  let history: unknown[] = [];
  if (previous) {
    try {
      const parsed: unknown = JSON.parse(previous);
      if (Array.isArray(parsed)) history = parsed;
    } catch {
      history = [];
    }
  }
  return JSON.stringify([...history, revision]);
}

const REVIEW_TRANSITIONS: Record<ReviewPeriodStatus, ReviewPeriodStatus[]> = {
  UPCOMING: ["OPEN"],
  OPEN: ["SCORING"],
  SCORING: ["APPROVAL"],
  APPROVAL: ["CLOSED"],
  CLOSED: [],
};

export function canTransitionReviewPeriod(from: ReviewPeriodStatus, to: ReviewPeriodStatus): boolean {
  return REVIEW_TRANSITIONS[from].includes(to);
}

export function assertReviewPeriodTransition(from: ReviewPeriodStatus, to: ReviewPeriodStatus): void {
  if (!canTransitionReviewPeriod(from, to)) {
    throw new ReviewWorkflowError(`Illegal review period transition: ${from} → ${to}.`);
  }
}

export function validateKpiTemplateItems(items: Array<Pick<KpiTemplateItem, "text" | "weight" | "order">>): void {
  if (items.length === 0) throw new ReviewWorkflowError("A KPI template must contain at least one item.");
  if (items.some((item) => !item.text.trim())) throw new ReviewWorkflowError("KPI template text cannot be empty.");
  if (items.some((item) => !Number.isFinite(item.weight) || item.weight < 0)) {
    throw new ReviewWorkflowError("KPI template weights must be non-negative numbers.");
  }
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0 || Math.abs(total - 100) > 0.01) {
    throw new ReviewWorkflowError("KPI template weights must total 100.");
  }
}

export async function createKpiTemplateDraft(params: {
  roleId: number;
  items: Array<{ text: string; weight: number; order: number; type?: KpiType }>;
  actorId?: number;
}) {
  validateKpiTemplateItems(params.items);
  if (params.items.some((item) => item.type === "SYSTEM")) {
    throw new ReviewWorkflowError("SYSTEM KPIs require a deterministic evidence provider and cannot be activated yet.");
  }
  return prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id: params.roleId }, select: { id: true } });
    if (!role) throw new ReviewWorkflowError("KPI template role not found.");
    const latest = await tx.kpiTemplate.findFirst({ where: { roleId: params.roleId }, orderBy: { version: "desc" }, select: { version: true } });
    const template = await tx.kpiTemplate.create({
      data: {
        roleId: params.roleId,
        version: (latest?.version ?? 0) + 1,
        status: "DRAFT",
        items: { create: params.items.map((item) => ({ text: item.text.trim(), weight: item.weight, order: item.order, type: item.type ?? "MANUAL" })) },
      },
      include: { items: { orderBy: { order: "asc" } } },
    });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: params.actorId ?? null, action: "KPI_TEMPLATE_CREATED", details: `Created draft KPI template #${template.id} for role #${params.roleId}.` });
    return template;
  }, { isolationLevel: "Serializable" });
}

export async function resolveKpiTemplate(params: { roleId: number; reviewPeriodDate: Date }) {
  const candidates = await prisma.kpiTemplate.findMany({
    where: {
      roleId: params.roleId,
      status: "ACTIVE",
      AND: [
        { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: params.reviewPeriodDate } }] },
        { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: params.reviewPeriodDate } }] },
      ],
    },
    include: { items: { orderBy: { order: "asc" } }, role: true },
    orderBy: { version: "desc" },
  });
  if (candidates.length === 0) throw new ReviewWorkflowError(`No active KPI template exists for role ${params.roleId} on ${params.reviewPeriodDate.toISOString().slice(0, 10)}.`);
  if (candidates.length > 1) throw new ReviewWorkflowError(`Multiple active KPI templates overlap for role ${params.roleId} on ${params.reviewPeriodDate.toISOString().slice(0, 10)}.`);
  validateKpiTemplateItems(candidates[0].items);
  return candidates[0];
}

export async function activateKpiTemplate(templateId: number, effectiveFrom: Date, effectiveUntil?: Date | null, actorId?: number) {
  if (effectiveUntil && effectiveUntil <= effectiveFrom) throw new ReviewWorkflowError("Template effectiveUntil must be after effectiveFrom.");
  return prisma.$transaction(async (tx) => {
    const template = await tx.kpiTemplate.findUnique({ where: { id: templateId }, include: { role: true, items: true } });
    if (!template) throw new ReviewWorkflowError("KPI template not found.");
    if (template.status !== "DRAFT") throw new ReviewWorkflowError("Only draft KPI templates may be activated.");
    validateKpiTemplateItems(template.items);
    const overlap = await tx.kpiTemplate.findFirst({
      where: {
        roleId: template.roleId,
        status: "ACTIVE",
        id: { not: templateId },
        AND: [
          { OR: [{ effectiveFrom: null }, { effectiveFrom: { lt: effectiveUntil ?? new Date("9999-12-31") } }] },
          { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: effectiveFrom } }] },
        ],
      },
      select: { id: true, version: true },
    });
    if (overlap) throw new ReviewWorkflowError(`Template activation overlaps active version ${overlap.version}.`);
    const activated = await tx.kpiTemplate.update({ where: { id: templateId }, data: { status: "ACTIVE", effectiveFrom, effectiveUntil: effectiveUntil ?? null } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actorId ?? null, action: "KPI_TEMPLATE_ACTIVATED", details: `Activated KPI template #${templateId}.` });
    return activated;
  }, { isolationLevel: "Serializable" });
}

export async function retireKpiTemplate(templateId: number, effectiveUntil: Date = new Date(), actorId?: number) {
  return prisma.$transaction(async (tx) => {
    const template = await tx.kpiTemplate.findUnique({ where: { id: templateId }, select: { id: true, status: true, effectiveFrom: true } });
    if (!template) throw new ReviewWorkflowError("KPI template not found.");
    if (template.status !== "ACTIVE") throw new ReviewWorkflowError("Only active KPI templates may be retired.");
    if (template.effectiveFrom && effectiveUntil <= template.effectiveFrom) throw new ReviewWorkflowError("Template retirement must be after activation.");
    const retired = await tx.kpiTemplate.update({ where: { id: templateId }, data: { status: "RETIRED", effectiveUntil } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actorId ?? null, action: "KPI_TEMPLATE_RETIRED", details: `Retired KPI template #${templateId}.` });
    return retired;
  }, { isolationLevel: "Serializable" });
}

export async function findCurrentReviewPeriod(reviewPeriodDate: Date) {
   const periods = await prisma.reviewPeriod.findMany({
    where: { startDate: { lte: reviewPeriodDate }, endDate: { gt: reviewPeriodDate }, status: { not: "CLOSED" } },
    orderBy: { startDate: "desc" },
  });
  if (periods.length > 1) throw new ReviewWorkflowError(`Multiple open review periods overlap ${reviewPeriodDate.toISOString().slice(0, 10)}.`);
  return periods[0] ?? null;
}

export async function resolveReviewPeriod(reviewPeriodDate: Date) {
  const period = await findCurrentReviewPeriod(reviewPeriodDate);
  if (!period) throw new ReviewWorkflowError(`No open review period contains ${reviewPeriodDate.toISOString().slice(0, 10)}.`);
  return period;
}

export async function createReviewPeriod(params: {
  type: ReviewFrequency;
  label: string;
  startDate: Date;
  endDate: Date;
  scoringDeadline?: Date | null;
  approvalDeadline?: Date | null;
  actorId?: number;
}) {
  if (!params.label.trim()) throw new ReviewWorkflowError("Review period label is required.");
  if (Number.isNaN(params.startDate.getTime()) || Number.isNaN(params.endDate.getTime()) || params.endDate <= params.startDate) {
    throw new ReviewWorkflowError("Review period end date must be after its start date.");
  }
  if (params.scoringDeadline && (params.scoringDeadline < params.startDate || params.scoringDeadline > params.endDate)) throw new ReviewWorkflowError("Scoring deadline must fall inside the review period.");
  if (params.approvalDeadline && (params.approvalDeadline < params.startDate || params.approvalDeadline < (params.scoringDeadline ?? params.startDate))) throw new ReviewWorkflowError("Approval deadline must follow scoring and fall inside the review period.");
  return prisma.$transaction(async (tx) => {
    const overlap = await tx.reviewPeriod.findFirst({ where: { startDate: { lt: params.endDate }, endDate: { gt: params.startDate }, status: { not: "CLOSED" } }, select: { id: true, label: true } });
    if (overlap) throw new ReviewWorkflowError(`Review period overlaps ${overlap.label}.`);
    const { actorId, ...periodData } = params;
    const created = await tx.reviewPeriod.create({ data: { ...periodData, label: params.label.trim(), status: "UPCOMING" } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actorId ?? null, action: "REVIEW_PERIOD_CREATED", details: `Created review period #${created.id} (${params.type}).` });
    return created;
  }, { isolationLevel: "Serializable" });
}

export async function transitionReviewPeriod(reviewPeriodId: number, to: ReviewPeriodStatus, actorId?: number) {
  return prisma.$transaction(async (tx) => {
    const period = await tx.reviewPeriod.findUnique({ where: { id: reviewPeriodId } });
    if (!period) throw new ReviewWorkflowError("Review period not found.");
    assertReviewPeriodTransition(period.status, to);
    const updated = await tx.reviewPeriod.update({ where: { id: reviewPeriodId }, data: { status: to } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actorId ?? null, action: "REVIEW_PERIOD_TRANSITIONED", details: `Review period #${reviewPeriodId}: ${period.status} to ${to}.` });
    return updated;
  }, { isolationLevel: "Serializable" });
}

export async function getScoringTemplateForUser(targetUserId: number, reviewPeriodDate: Date = new Date()) {
  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { roleId: true } });
  if (!target?.roleId) throw new ReviewWorkflowError("The user has no staff role and cannot be scored.");
  return resolveKpiTemplate({ roleId: target.roleId, reviewPeriodDate });
}

const legacyScoreSnapshot = { scoreItems: { include: { evidence: true } }, approvalSteps: true } as const;

type LegacyScoreSnapshot = Prisma.WeeklyScoreGetPayload<{ include: typeof legacyScoreSnapshot }>;
type LegacyResolution =
  | { status: "UNAMBIGUOUS_MATCH"; score: LegacyScoreSnapshot }
  | { status: "NO_MATCH" | "AMBIGUOUS" };

/** Match the migration's unique weekly-label rule; an ISO-week projection alone is never ownership proof. */
export async function resolveLegacyScoreForReviewPeriod(
  tx: Prisma.TransactionClient,
  params: { targetUserId: number; reviewPeriod: ReviewPeriod },
): Promise<LegacyResolution> {
  if (params.reviewPeriod.type !== "WEEKLY") return { status: "NO_MATCH" };
  const candidates = await tx.weeklyScore.findMany({
    where: { targetUserId: params.targetUserId, reviewPeriodId: null, isoWeek: params.reviewPeriod.label },
    include: legacyScoreSnapshot,
    take: 2,
  });
  if (candidates.length === 0) return { status: "NO_MATCH" };
  if (candidates.length !== 1) return { status: "AMBIGUOUS" };

  const matchingPeriods = await tx.reviewPeriod.count({
    where: { type: "WEEKLY", label: params.reviewPeriod.label },
  });
  if (matchingPeriods !== 1) return { status: "AMBIGUOUS" };
  return { status: "UNAMBIGUOUS_MATCH", score: candidates[0] };
}

export async function submitWeeklyScore(params: {
  scorerId: number;
  targetUserId: number;
  ratings: RatingInput[];
  comment: string | null;
  reviewPeriodId?: number;
  whatWentWell?: string | null;
  improvementAreas?: string | null;
  nextPeriodFocus?: string | null;
  employeeComment?: string | null;
}): Promise<void> {
  const { scorerId, targetUserId, ratings, comment } = params;
  const reviewDate = new Date();
  const reviewPeriod = params.reviewPeriodId
    ? await prisma.reviewPeriod.findUnique({ where: { id: params.reviewPeriodId } })
    : await resolveReviewPeriod(reviewDate);
  if (!reviewPeriod) throw new ScoreSubmissionError("Review period not found.");
  if (reviewPeriod.status !== "OPEN" && reviewPeriod.status !== "SCORING") {
    throw new ScoreSubmissionError(`Review period is ${reviewPeriod.status.toLowerCase()} and cannot accept scores.`);
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: { role: true, department: true },
  });
  if (!target || !target.isActive || !target.roleId) throw new ScoreSubmissionError("Scored user is not eligible.");
  const template = await resolveKpiTemplate({ roleId: target.roleId, reviewPeriodDate: reviewPeriod.startDate });
  const templateItemIds = new Set(template.items.map((item) => item.id));
  if (ratings.some((rating) => !templateItemIds.has(rating.kpiId))) {
    throw new ScoreSubmissionError("Ratings do not belong to the active KPI template.");
  }

  if (ratings.length === 0) {
    throw new ScoreSubmissionError("Rate at least one KPI.");
  }

  const averagePercent = computeWeightedAverage(ratings);

  const chain = await getApprovalChain(scorerId);
  const status: "APPROVED" | "PENDING" = chain.length === 0 ? "APPROVED" : "PENDING";
  const currentApproverId = chain.length === 0 ? null : chain[0].id;

  const itemsData = ratings.map((r) => ({
    kpiId: null,
    templateItemId: r.kpiId,
    kpiText: r.kpiText,
    rating: r.rating,
    order: r.order,
    weight: r.weight,
    kpiType: r.kpiType ?? "MANUAL",
    ...(r.evidence?.length ? { evidence: { create: r.evidence } } : {}),
  }));
  const stepsData = chain.map((approver, index) => ({
    approverId: approver.id,
    stepOrder: index,
  }));

  // F2: ownership is resolved from the F1 Resource context on the period's ownership date. It is only
  // *used* when this review does not exist yet; an existing review keeps its stored owner.
  const resolvedOwnership = await resolveScoringOwnership(targetUserId, reviewPeriod.id);
  const legacyIsoWeek = isoWeekOf(reviewPeriod.startDate);
  await prisma.$transaction(async (tx) => {
    const currentPeriodScore = await tx.weeklyScore.findUnique({
      where: { targetUserId_reviewPeriodId: { targetUserId, reviewPeriodId: reviewPeriod.id } },
      include: legacyScoreSnapshot,
    });
    const legacy = currentPeriodScore ? null : await resolveLegacyScoreForReviewPeriod(tx, { targetUserId, reviewPeriod });
    const existing = currentPeriodScore ?? (legacy?.status === "UNAMBIGUOUS_MATCH" ? legacy.score : null);
    // Ownership gate: an existing review is governed by its stored (historical) owner; a new one by the
    // freshly resolved owner. Unresolved ownership fails closed.
    let newOwnership: Extract<typeof resolvedOwnership, { status: "RESOLVED" }>["ownership"] | null = null;
    if (existing) {
      const owner = existing.scoringOwnerId ?? existing.scorerId;
      if (owner !== scorerId) throw new ScoreSubmissionError("This review belongs to another scorer and cannot be changed by you.");
    } else {
      if (resolvedOwnership.status === "UNRESOLVED") throw new ScoreSubmissionError(resolvedOwnership.message);
      if (resolvedOwnership.ownership.ownerId !== scorerId) throw new ScoreSubmissionError("You are not the scoring owner for this person in this review period.");
      newOwnership = resolvedOwnership.ownership;
    }

    if (existing && (existing.status === "APPROVED" || existing.acknowledgedAt || existing.status === "PENDING")) {
      throw new ScoreSubmissionError("This review is finalized or awaiting approval and cannot be overwritten.");
    }

    const snapshot = {
      scorerId,
      status,
      averagePercent,
      comment,
      whatWentWell: params.whatWentWell ?? null,
      improvementAreas: params.improvementAreas ?? null,
      nextPeriodFocus: params.nextPeriodFocus ?? null,
      employeeComment: params.employeeComment ?? null,
      currentApproverId,
      rejectionNote: null,
      rejectedById: null,
      rejectedAt: null,
      acknowledgedAt: null,
      acknowledgedById: null,
      reviewPeriodId: reviewPeriod.id,
      templateId: template.id,
      templateVersion: template.version,
      staffRoleIdAtTime: target.roleId,
      staffRoleNameAtTime: target.role?.name ?? null,
      departmentIdAtTime: target.departmentId,
      departmentNameAtTime: target.department?.name ?? null,
      managerIdAtTime: target.reportsToId,
    };

    if (!existing) {
      await tx.weeklyScore.create({
        data: {
          targetUserId,
          isoWeek: legacyIsoWeek,
          ...snapshot,
          ...(newOwnership ? {
            scoringOwnerId: newOwnership.ownerId,
            scoringOwnerType: newOwnership.ownerType,
            scoringResourceState: newOwnership.resourceState,
            scoringOwnershipDate: newOwnership.ownershipDate,
            scoringProjectId: newOwnership.projectId,
            scoringProjectName: newOwnership.projectName,
            scoringProjectCount: newOwnership.projectCount,
            scoringTeamLeadId: newOwnership.teamLeadId,
            scoringDevelopmentManagerId: newOwnership.developmentManagerId,
          } : {}),
          scoreItems: { create: itemsData },
          approvalSteps: { create: stepsData },
        },
      });
    } else {
      const previousRevision = appendRevisionHistory(existing.revisionHistory, {
        revision: existing.revision,
        status: existing.status,
        averagePercent: existing.averagePercent,
        comment: existing.comment,
        whatWentWell: existing.whatWentWell,
        improvementAreas: existing.improvementAreas,
        nextPeriodFocus: existing.nextPeriodFocus,
        employeeComment: existing.employeeComment,
        submittedAt: existing.submittedAt,
        updatedAt: existing.updatedAt,
        rejectionNote: existing.rejectionNote,
        rejectedAt: existing.rejectedAt,
        rejectedById: existing.rejectedById,
        acknowledgedAt: existing.acknowledgedAt,
        acknowledgedById: existing.acknowledgedById,
        scorerId: existing.scorerId,
        currentApproverId: existing.currentApproverId,
        reviewPeriodId: existing.reviewPeriodId,
        templateId: existing.templateId,
        templateVersion: existing.templateVersion,
        staffRoleIdAtTime: existing.staffRoleIdAtTime,
        staffRoleNameAtTime: existing.staffRoleNameAtTime,
        departmentIdAtTime: existing.departmentIdAtTime,
        departmentNameAtTime: existing.departmentNameAtTime,
        managerIdAtTime: existing.managerIdAtTime,
        scoringOwnerId: existing.scoringOwnerId,
        scoringOwnerType: existing.scoringOwnerType,
        scoringOwnershipDate: existing.scoringOwnershipDate,
        scoreItems: existing.scoreItems,
        approvalSteps: existing.approvalSteps,
      });
      await tx.weeklyScore.update({
        where: { id: existing.id },
        data: {
          ...snapshot,
          revision: { increment: 1 },
          revisionHistory: previousRevision,
          scoreItems: { deleteMany: {}, create: itemsData },
          approvalSteps: { deleteMany: {}, create: stepsData },
        },
      });
    }
    await writeOperationalAudit(tx, {
      category: "USER", actorId: scorerId, action: "SCORE_SUBMITTED", targetUserId,
      details: `Submitted ${reviewPeriod.label} score (${Math.round(averagePercent)}%) using KPI template v${template.version}.`,
    });
  }, { isolationLevel: "Serializable" });

  if (chain.length > 0) {
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { fullName: true },
    });
    await notify("SCORE_SUBMITTED", {
      userId: chain[0].id,
      to: chain[0].email,
      subject: `Score pending your approval — ${targetUser?.fullName ?? "a team member"}`,
      text: `${targetUser?.fullName ?? "A team member"}'s ${reviewPeriod.label} score (${Math.round(
        averagePercent,
      )}%) is pending your approval in XOne.`,
      link: "/approvals",
    });
  }
}
