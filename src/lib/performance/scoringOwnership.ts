/**
 * F2 — Dynamic scoring ownership (Performance side).
 *
 * The owner of a review is derived from the F1 effective Resource context on the
 * period's ownership date. This module never reads assignment / project /
 * team tables: it consumes `resolveEffectiveResourceContexts` from the F1 public
 * Resource contract and only adds Core lookups (users, roles).
 *
 *   1 effective project  -> that assignment's responsible Team Lead
 *   2+ effective projects -> the Head of Delivery (the single active user whose staff role is top of hierarchy)
 *   0 (Bench)             -> unchanged pre-F2 rule: the person's direct manager
 *
 * Once a review exists, its stored snapshot is the owner; nothing here is consulted again.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { resolveEffectiveResourceContexts } from "@/lib/resource/public";
import {
   decideScoringOwnership,
   ownershipDateForPeriod,
   type PersonRef,
   type ScoringOwnershipResult,
   type ScoringOwnershipSnapshot,
} from "@/lib/performance/scoringOwnershipCore";

export type { ScoringOwnershipResult, ScoringOwnershipSnapshot };
export { ownershipDateForPeriod };

const unresolved = (code: Extract<ScoringOwnershipResult, { status: "UNRESOLVED" }>["code"], message: string): ScoringOwnershipResult => ({ status: "UNRESOLVED", code, message });

/** Head of Delivery = active, non-suspended users whose staff role is top of hierarchy. */
export async function loadHodCandidates(): Promise<PersonRef[]> {
   const users = await prisma.user.findMany({
      where: { isActive: true, isSuspended: false, role: { isTopOfHierarchy: true } },
      select: { id: true, fullName: true },
   });
   return users.map((user) => ({ userId: user.id, fullName: user.fullName }));
}

export async function resolveScoringOwnershipsForPeriod(
   targetUserIds: number[],
   period: { endDate: Date },
): Promise<Map<number, ScoringOwnershipResult>> {
   const ids = [...new Set(targetUserIds)];
   const results = new Map<number, ScoringOwnershipResult>();
   if (ids.length === 0) return results;
   const ownershipDate = ownershipDateForPeriod(period);

   const [targets, hodCandidates] = await Promise.all([
      prisma.user.findMany({
         where: { id: { in: ids } },
         select: {
            id: true, isActive: true, roleId: true,
            reportsTo: { select: { id: true, fullName: true, isActive: true, isSuspended: true } },
         },
      }),
      loadHodCandidates(),
   ]);
   const targetById = new Map(targets.map((target) => [target.id, target]));

   let contexts: Awaited<ReturnType<typeof resolveEffectiveResourceContexts>> | null = null;
   let contextFailure: string | null = null;
   try {
      contexts = await resolveEffectiveResourceContexts(ids, ownershipDate);
   } catch (error) {
      contextFailure = error instanceof Error ? error.message : "Resource context is unavailable.";
   }

   for (const id of ids) {
      const target = targetById.get(id);
      if (!target || !target.isActive || !target.roleId) {
         results.set(id, unresolved("TARGET_NOT_ELIGIBLE", "The scored user is not an active user with a staff role."));
         continue;
      }
      const context = contexts?.get(id);
      if (!context) {
         results.set(id, unresolved("RESOURCE_CONTEXT_UNAVAILABLE", `Resource ownership could not be determined${contextFailure ? ` (${contextFailure})` : ""}; scoring is blocked until it is available.`));
         continue;
      }
      results.set(id, decideScoringOwnership({
         targetUserId: id,
         ownershipDate,
         context,
         hodCandidates,
         fallbackManager: target.reportsTo
            ? { userId: target.reportsTo.id, fullName: target.reportsTo.fullName, isActive: target.reportsTo.isActive && !target.reportsTo.isSuspended }
            : null,
      }));
   }
   return results;
}

/** The single authoritative resolver for one review: targetUserId + reviewPeriodId. */
export async function resolveScoringOwnership(targetUserId: number, reviewPeriodId: number): Promise<ScoringOwnershipResult> {
   const period = await prisma.reviewPeriod.findUnique({ where: { id: reviewPeriodId }, select: { endDate: true } });
   if (!period) return unresolved("REVIEW_PERIOD_NOT_FOUND", "Review period not found.");
   const results = await resolveScoringOwnershipsForPeriod([targetUserId], period);
   return results.get(targetUserId) ?? unresolved("TARGET_NOT_ELIGIBLE", "The scored user is not eligible.");
}

export type ScoringAuthorization =
   | { allowed: true; ownerId: number; source: "EXISTING_REVIEW" | "RESOLVED"; ownership: ScoringOwnershipSnapshot | null }
   | { allowed: false; message: string; code: string };

/**
 * May `actorId` submit / resubmit the review for (targetUserId, period)?
 * An existing review is governed by its stored owner (historical ownership);
 * only a not-yet-created review is resolved from today's Resource context.
 */
export async function authorizeScoring(params: {
   actorId: number;
   targetUserId: number;
   reviewPeriod: { id: number; endDate: Date };
}): Promise<ScoringAuthorization> {
   if (params.actorId === params.targetUserId) {
      return { allowed: false, code: "SELF_SCORING", message: "A person cannot score themselves." };
   }
   const existing = await prisma.weeklyScore.findUnique({
      where: { targetUserId_reviewPeriodId: { targetUserId: params.targetUserId, reviewPeriodId: params.reviewPeriod.id } },
      select: { scorerId: true, scoringOwnerId: true },
   });
   if (existing) {
      const ownerId = existing.scoringOwnerId ?? existing.scorerId;
      return ownerId === params.actorId
         ? { allowed: true, ownerId, source: "EXISTING_REVIEW", ownership: null }
         : { allowed: false, code: "NOT_OWNER", message: "This review belongs to another scorer and cannot be changed by you." };
   }
   const resolved = await resolveScoringOwnershipsForPeriod([params.targetUserId], params.reviewPeriod).then((map) => map.get(params.targetUserId));
   if (!resolved || resolved.status === "UNRESOLVED") {
      return { allowed: false, code: resolved?.code ?? "TARGET_NOT_ELIGIBLE", message: resolved?.message ?? "The scored user is not eligible." };
   }
   if (resolved.ownership.ownerId !== params.actorId) {
      return { allowed: false, code: "NOT_OWNER", message: "You are not the scoring owner for this person in this review period." };
   }
   return { allowed: true, ownerId: params.actorId, source: "RESOLVED", ownership: resolved.ownership };
}
