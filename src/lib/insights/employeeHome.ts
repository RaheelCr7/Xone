import { SCORING_ENABLED } from "@/lib/features";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
/**
 * F4 — Home composition. Everything is read through the existing public contracts (effective Resource context,
 * availability, scoring queue, Attention); Home owns no data and duplicates no state. Each block reports its own
 * availability so one failing module never hides the others.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { hasCapability } from "@/lib/auth";
import { resolveEffectiveResourceContext, type EffectiveAssignmentContext } from "@/lib/resource/effectiveContext";
import { resolveUserAvailability, type UserAvailability } from "@/lib/leave/availability";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import { getScoringWork } from "@/lib/performance/scoringQueue";
import { getAttentionCentre, type AttentionItem } from "@/lib/insights/attentionCentre";
import { getProjectReadiness } from "@/lib/project/readiness";
import { available, type ModuleAvailability } from "@/lib/insights/availability";
import { getLeadershipProjects } from "@/lib/projectMembership";

interface HomeWork {
   state: "SINGLE" | "SHARED" | "BENCH" | "NO_PROJECT";
   assignments: EffectiveAssignmentContext[];
   upcoming: EffectiveAssignmentContext[];
   leadershipProjects: Awaited<ReturnType<typeof getLeadershipProjects>>;
   projectCount: number;
}

interface HomePerformance {
   periodLabel: string | null;
   myReviewStatus: string | null;
   latestScorePercent: number | null;
}

interface HomeResponsibilities {
   scoringDue: number | null;
   leaveApprovalsWaiting: number;
   performanceApprovalsWaiting: number;
   managedProjects: { projectId: number; name: string; state: "READY" | "BLOCKED"; blockers: string[] }[];
}

export interface EmployeeHome {
   work: ModuleAvailability<HomeWork>;
   availability: ModuleAvailability<UserAvailability>;
   performance: ModuleAvailability<HomePerformance>;
   attention: ModuleAvailability<{ items: AttentionItem[]; total: number }>;
   responsibilities: ModuleAvailability<HomeResponsibilities>;
}

export async function getEmployeeHome(user: UserWithRole, now: Date = new Date()): Promise<EmployeeHome> {
   const [work, availability, performance, attention, responsibilities] = await Promise.all([
      available(async (): Promise<HomeWork> => {
         const [context, leadership] = await Promise.all([resolveEffectiveResourceContext(user.id, now), getLeadershipProjects(user.id, now)]);
         const leadershipProjects = leadership.filter(p => p.status !== "COMPLETED" && p.status !== "CANCELLED");
         const projectCount = new Set([...context.assignments.map(a => a.projectId), ...leadershipProjects.map(p => p.id)]).size;
         return { state: projectCount > 1 ? "SHARED" : projectCount === 1 ? "SINGLE" : context.requiresProject ? "BENCH" : "NO_PROJECT", assignments: context.assignments, upcoming: context.futureAssignments, leadershipProjects, projectCount };
      }, "Your project assignments could not be loaded."),
      available(() => resolveUserAvailability(user.id), "Your availability could not be loaded."),
      available(async (): Promise<HomePerformance> => {
         if (!SCORING_ENABLED) return { periodLabel: null, myReviewStatus: null, latestScorePercent: null };
         const period = await findCurrentReviewPeriod(now).catch(() => null);
         const [mine, latest] = await Promise.all([
            period ? prisma.weeklyScore.findUnique({ where: { targetUserId_reviewPeriodId: { targetUserId: user.id, reviewPeriodId: period.id } }, select: { status: true } }) : Promise.resolve(null),
            prisma.weeklyScore.findFirst({ where: { targetUserId: user.id, status: "APPROVED" }, orderBy: { reviewPeriod: { endDate: "desc" } }, select: { averagePercent: true } }),
         ]);
         return { periodLabel: period?.label ?? null, myReviewStatus: mine?.status ?? null, latestScorePercent: latest ? Math.round(latest.averagePercent) : null };
      }, "Your performance status could not be loaded."),
      available(async () => {
         const centre = await getAttentionCentre(user);
         const items = [...centre.critical, ...centre.warnings, ...centre.info];
         return { items: items.slice(0, 5), total: items.length };
      }, "Attention could not be loaded."),
      available(async (): Promise<HomeResponsibilities> => {
         const period = SCORING_ENABLED && hasCapability(user, "canViewPerformanceDetail") ? await findCurrentReviewPeriod(now).catch(() => null) : null;
         const [scoring, leaveApprovals, perfApprovals, managed] = await Promise.all([
            period ? getScoringWork(user.id, period).then((result) => result.rows.filter((row) => row.score === null || row.score.status === "REJECTED").length) : Promise.resolve(null),
            prisma.leaveRequest.count({ where: { approverId: user.id, status: "PENDING" } }),
            SCORING_ENABLED ? prisma.weeklyScore.count({ where: { currentApproverId: user.id, status: "PENDING" } }) : Promise.resolve(0),
            withAutomaticRelations(prisma.project.findMany({ where: { developmentManagerUserId: user.id, status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true } })),
         ]);
         const readiness = managed.length === 0 ? [] : (await getProjectReadiness(undefined, now)).filter((row) => managed.some((project) => project.id === row.projectId));
         return {
            scoringDue: scoring, leaveApprovalsWaiting: leaveApprovals, performanceApprovalsWaiting: perfApprovals,
            managedProjects: readiness.map((row) => ({ projectId: row.projectId, name: row.name, state: row.state, blockers: row.blockers.map((blocker) => blocker.message) })),
         };
      }, "Your responsibilities could not be loaded."),
   ]);
   return { work, availability, performance, attention, responsibilities };
}
