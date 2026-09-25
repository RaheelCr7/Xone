import "server-only";
import { prisma } from "@/lib/prisma";
import { resolveScoringOwnershipsForPeriod, type ScoringOwnershipSnapshot } from "@/lib/performance/scoringOwnership";
import { describeOwnership } from "@/lib/performance/scoringOwnershipCore";

export interface ScoringWorkRow {
   userId: number;
   fullName: string;
   roleName: string | null;
   /** Existing review for the period, if any. */
   score: { id: number; status: string; averagePercent: number } | null;
   /** Human explanation ("Responsible Team Lead — Artea"); never an id. */
   reason: string;
}

export interface OwnershipProblem {
   userId: number;
   fullName: string;
   message: string;
}

/**
 * Reviews `viewerId` actually owns for a review period. Existing reviews follow their stored owner;
 * people without a review yet follow dynamic ownership. The generic reporting hierarchy is not consulted
 * here (except through the Bench rule inside the resolver).
 */
export async function getScoringWork(viewerId: number, period: { id: number; endDate: Date }): Promise<{ rows: ScoringWorkRow[]; problems: OwnershipProblem[] }> {
   const candidates = await prisma.user.findMany({
      where: { isActive: true, roleId: { not: null }, id: { not: viewerId } },
      select: { id: true, fullName: true, role: { select: { name: true } } },
      orderBy: { fullName: "asc" },
   });
   const ids = candidates.map((user) => user.id);
   const scores = ids.length === 0 ? [] : await prisma.weeklyScore.findMany({
      where: { targetUserId: { in: ids }, reviewPeriodId: period.id },
      select: {
         id: true, targetUserId: true, status: true, averagePercent: true, scorerId: true, scoringOwnerId: true,
         scoringOwnerType: true, scoringResourceState: true, scoringProjectName: true, scoringProjectCount: true,
      },
   });
   const scoreByTarget = new Map(scores.map((score) => [score.targetUserId, score]));
   const withoutReview = ids.filter((id) => !scoreByTarget.has(id));
   const resolved = await resolveScoringOwnershipsForPeriod(withoutReview, period);

   const rows: ScoringWorkRow[] = [];
   const problems: OwnershipProblem[] = [];
   for (const user of candidates) {
      const score = scoreByTarget.get(user.id);
      if (score) {
         if ((score.scoringOwnerId ?? score.scorerId) !== viewerId) continue;
         rows.push({
            userId: user.id, fullName: user.fullName, roleName: user.role?.name ?? null,
            score: { id: score.id, status: score.status, averagePercent: score.averagePercent },
            reason: describeOwnership({ ownerType: score.scoringOwnerType, resourceState: score.scoringResourceState, projectName: score.scoringProjectName, projectCount: score.scoringProjectCount }),
         });
         continue;
      }
      const result = resolved.get(user.id);
      if (!result) continue;
      if (result.status === "UNRESOLVED") {
         if (result.code !== "NO_FALLBACK_MANAGER") problems.push({ userId: user.id, fullName: user.fullName, message: result.message });
         continue;
      }
      if (result.ownership.ownerId !== viewerId) continue;
      rows.push({ userId: user.id, fullName: user.fullName, roleName: user.role?.name ?? null, score: null, reason: describeOwnership(result.ownership) });
   }
   return { rows, problems };
}

export type { ScoringOwnershipSnapshot };

/** Everyone whose owner cannot be resolved for the period (a configuration problem to fix), for Management. */
export async function listOwnershipProblems(period: { id: number; endDate: Date }): Promise<OwnershipProblem[]> {
   const candidates = await prisma.user.findMany({
      where: { isActive: true, roleId: { not: null } },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
   });
   const existing = await prisma.weeklyScore.findMany({
      where: { reviewPeriodId: period.id, targetUserId: { in: candidates.map((user) => user.id) } },
      select: { targetUserId: true },
   });
   const scored = new Set(existing.map((row) => row.targetUserId));
   const pending = candidates.filter((user) => !scored.has(user.id));
   const resolved = await resolveScoringOwnershipsForPeriod(pending.map((user) => user.id), period);
   return pending.flatMap((user) => {
      const result = resolved.get(user.id);
      // "No project and no manager" is how the top of the hierarchy has always been (never scored); it is not a
      // configuration problem introduced by dynamic ownership, so it is not reported.
      return result?.status === "UNRESOLVED" && result.code !== "NO_FALLBACK_MANAGER"
         ? [{ userId: user.id, fullName: user.fullName, message: result.message }] : [];
   });
}

export interface UnscoredWork {
   ownerId: number;
   email: string | null;
   fullNames: string[];
}

/**
 * Who still owes a score for the period, grouped by the person who owns it: dynamic owners for people with
 * no review yet, and the stored owner for reviews that were sent back for changes. Used by reminders so the
 * nudge reaches the owner and nobody else.
 */
export async function getUnscoredWorkByOwner(period: { id: number; endDate: Date }): Promise<UnscoredWork[]> {
   const candidates = await prisma.user.findMany({
      where: { isActive: true, roleId: { not: null } },
      select: { id: true, fullName: true },
   });
   const ids = candidates.map((user) => user.id);
   const scores = ids.length === 0 ? [] : await prisma.weeklyScore.findMany({
      where: { targetUserId: { in: ids }, reviewPeriodId: period.id },
      select: { targetUserId: true, status: true, scorerId: true, scoringOwnerId: true },
   });
   const scoreByTarget = new Map(scores.map((score) => [score.targetUserId, score]));
   const withoutReview = ids.filter((id) => !scoreByTarget.has(id));
   const resolved = await resolveScoringOwnershipsForPeriod(withoutReview, period);

   const byOwner = new Map<number, string[]>();
   const add = (ownerId: number, name: string) => byOwner.set(ownerId, [...(byOwner.get(ownerId) ?? []), name]);
   for (const user of candidates) {
      const score = scoreByTarget.get(user.id);
      if (score) {
         if (score.status === "REJECTED") add(score.scoringOwnerId ?? score.scorerId, user.fullName);
         continue;
      }
      const result = resolved.get(user.id);
      if (result?.status === "RESOLVED") add(result.ownership.ownerId, user.fullName);
   }
   if (byOwner.size === 0) return [];
   const owners = await prisma.user.findMany({ where: { id: { in: [...byOwner.keys()] }, isActive: true }, select: { id: true, email: true } });
   return owners.map((owner) => ({ ownerId: owner.id, email: owner.email, fullNames: byOwner.get(owner.id) ?? [] }));
}
