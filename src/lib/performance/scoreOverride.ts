import "server-only";
import { DomainError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { computeWeightedAverage } from "@/lib/scoreMath";
import { appendRevisionHistory } from "@/lib/scoring";
import { validateOverrideReason } from "@/lib/performance/scoreRevisions";
import type { Rating } from "@/generated/prisma/client";

export class ScoreOverrideError extends DomainError {
   constructor(message: string) { super(message, "SCORE_OVERRIDE"); }
}

export interface OverrideInput {
   weeklyScoreId: number;
   /** New ratings by KPI template item; items not listed keep their current rating. */
   ratings: { templateItemId: number; rating: Rating }[];
   /** undefined = leave the comment unchanged. */
   comment?: string | null;
   reason: string;
}

/**
 * Management override of an existing score, as an explicit revisioned operation.
 * - requires `canManagePerformance` (the existing Management performance capability)
 * - requires a written reason
 * - preserves the prior state in revisionHistory and never touches the scorer,
 *   the scoring-ownership snapshot, the status or the approval steps
 * - writes the operational audit in the same transaction
 */
export async function overrideScore(actor: UserWithRole, input: OverrideInput): Promise<{ revision: number; averagePercent: number }> {
   if (!hasCapability(actor, "canManagePerformance")) throw new ScoreOverrideError("You do not have permission to override scores.");
   let reason: string;
   try {
      reason = validateOverrideReason(input.reason);
   } catch (error) {
      throw new ScoreOverrideError(error instanceof Error ? error.message : "A reason is required.");
   }

   return prisma.$transaction(async (tx) => {
      const score = await tx.weeklyScore.findUnique({
         where: { id: input.weeklyScoreId },
         include: { scoreItems: { include: { evidence: true }, orderBy: { order: "asc" } }, approvalSteps: true, reviewPeriod: { select: { id: true, label: true } } },
      });
      if (!score) throw new ScoreOverrideError("Score not found.");

      const requested = new Map<number, Rating>();
      for (const change of input.ratings) {
         if (requested.has(change.templateItemId)) throw new ScoreOverrideError("A KPI was listed twice.");
         requested.set(change.templateItemId, change.rating);
      }
      const knownItemIds = new Set(score.scoreItems.map((item) => item.templateItemId).filter((id): id is number => id !== null));
      for (const id of requested.keys()) if (!knownItemIds.has(id)) throw new ScoreOverrideError("A rating does not belong to this review's KPI template.");

      const nextItems = score.scoreItems.map((item) => ({
         ...item,
         rating: item.templateItemId !== null && requested.has(item.templateItemId) ? requested.get(item.templateItemId)! : item.rating,
      }));
      const changedItems = nextItems.filter((item, index) => item.rating !== score.scoreItems[index].rating);
      const nextComment = input.comment === undefined ? score.comment : (input.comment?.trim() || null);
      if (changedItems.length === 0 && nextComment === score.comment) throw new ScoreOverrideError("Nothing was changed.");

      const averagePercent = computeWeightedAverage(nextItems.map((item) => ({ rating: item.rating, weight: item.weight })));
      const ratingRows = (items: typeof nextItems) => items.map((item) => ({ templateItemId: item.templateItemId, kpiText: item.kpiText, rating: item.rating, weight: item.weight }));
      const now = new Date();

      const previous = {
         kind: "MANAGEMENT_OVERRIDE",
         revision: score.revision,
         status: score.status,
         averagePercent: score.averagePercent,
         comment: score.comment,
         scorerId: score.scorerId,
         scoringOwnerId: score.scoringOwnerId,
         scoringOwnerType: score.scoringOwnerType,
         scoringOwnershipDate: score.scoringOwnershipDate,
         currentApproverId: score.currentApproverId,
         acknowledgedAt: score.acknowledgedAt,
         acknowledgedById: score.acknowledgedById,
         updatedAt: score.updatedAt,
         ratings: ratingRows(score.scoreItems),
         approvalSteps: score.approvalSteps,
         overriddenById: actor.id,
         overrideReason: reason,
         overriddenAt: now.toISOString(),
         after: { averagePercent, comment: nextComment, ratings: ratingRows(nextItems) },
      };

      const guarded = await tx.weeklyScore.updateMany({
         where: { id: score.id, revision: score.revision },
         data: {
            averagePercent,
            comment: nextComment,
            revision: { increment: 1 },
            revisionHistory: appendRevisionHistory(score.revisionHistory, previous),
            lastOverriddenById: actor.id,
            lastOverriddenAt: now,
            lastOverrideReason: reason,
            // The employee must see and acknowledge the changed result again.
            acknowledgedAt: null,
            acknowledgedById: null,
         },
      });
      if (guarded.count !== 1) throw new ScoreOverrideError("The score changed while you were editing it; reload and try again.");
      for (const item of changedItems) {
         await tx.scoreItem.update({ where: { id: item.id }, data: { rating: item.rating } });
      }

      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: actor.id, action: "SCORE_MANAGEMENT_OVERRIDE", targetUserId: score.targetUserId,
         details: JSON.stringify({
            weeklyScoreId: score.id,
            reviewPeriodId: score.reviewPeriodId,
            reviewPeriod: score.reviewPeriod?.label ?? null,
            originalScorerId: score.scorerId,
            scoringOwnerType: score.scoringOwnerType,
            status: score.status,
            reason,
            before: { averagePercent: score.averagePercent, comment: score.comment, ratings: ratingRows(score.scoreItems) },
            after: { averagePercent, comment: nextComment, ratings: ratingRows(nextItems) },
            revision: score.revision + 1,
         }),
      });
      return { revision: score.revision + 1, averagePercent };
   }, { isolationLevel: "Serializable" });
}
