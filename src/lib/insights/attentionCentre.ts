import { SCORING_ENABLED } from "@/lib/features";
import { userRef } from "@/lib/selects";
/**
 * Unified Attention Centre Composition Service
 *
 * Aggregates authorized attention items from all enabled modules.
 * This is a COMPOSITION layer — it does NOT own business rules.
 * Each module remains authoritative for its own facts.
 */

import "server-only";
import { prisma } from "@/lib/prisma";
import { getAuthorizedPerformanceSummaries, type PerformanceSummary } from "@/lib/performance/public";
import { getAuthorizedResourceContexts, getAuthorizedReleaseBenchRisks, type ResourceContext, type ResourceReleaseRef } from "@/lib/resource/public";
import { getDemandStats } from "@/lib/resourceRequests";
import type { UserWithRole } from "@/lib/auth";
import { getPerformanceScope, getResourceScope } from "@/lib/authorization";
import { hasCapability } from "@/lib/auth";
import { addCalendarDays, formatLeaveRange, localCalendarDay, type LeavePortionValue } from "@/lib/leave/leaveRules";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import { getScoringWork } from "@/lib/performance/scoringQueue";
import { getProjectReadiness } from "@/lib/project/readiness";
import { canViewReadiness } from "@/lib/project/readinessAccess";
import { available, compositionStatus, type ModuleAvailability, type CompositionStatus } from "@/lib/insights/availability";

// ─── Types ───

type AttentionSeverity = "CRITICAL" | "WARNING" | "INFO";
type AttentionCategory = "RESOURCE" | "PERFORMANCE" | "APPROVAL" | "DEMAND" | "WARNING" | "SYSTEM";

export interface AttentionItem {
   id: string;
   sourceModule: "RESOURCE" | "PERFORMANCE" | "DEMAND" | "SYSTEM" | "LEAVE" | "PROJECT";
   category: AttentionCategory;
   subjectType: "USER" | "PROJECT" | "REQUEST" | "REVIEW";
   subjectId?: number;
   subjectName?: string;
   title: string;
   description: string;
   severity: AttentionSeverity;
   date?: Date;
   actionUrl?: string;
}

export interface AttentionCentre {
   status: CompositionStatus;
   availability: Record<"resource" | "performance" | "demand" | "approvals" | "workflow", { status: "AVAILABLE" } | { status: "UNAVAILABLE"; reason: string }>;
   critical: AttentionItem[];
   warnings: AttentionItem[];
   info: AttentionItem[];
   total: number;
}

// ─── Service ───

/**
 * Get attention items for a specific user based on their role and permissions.
 */
export async function getAttentionCentre(user: UserWithRole, scopeUserIds?: number[]): Promise<AttentionCentre> {
   const items: AttentionItem[] = [];
   const [resourceScope, performanceScope] = await Promise.all([
      available(() => getResourceScope(user), "Resource scope could not be loaded."),
      available(() => SCORING_ENABLED ? getPerformanceScope(user) : Promise.resolve([]), "Performance scope could not be loaded."),
   ]);
   const resourceIds = resourceScope.status === "AVAILABLE" ? resourceScope.data.filter((id) => !scopeUserIds || scopeUserIds.includes(id)) : [];
   const performanceIds = performanceScope.status === "AVAILABLE" ? performanceScope.data.filter((id) => !scopeUserIds || scopeUserIds.includes(id)) : [];
   const canPlanResources = hasCapability(user, "canAssignResources") || hasCapability(user, "canScheduleRelease") || hasCapability(user, "canEditAssignment");
   const resourceResult = resourceScope.status === "UNAVAILABLE" ? resourceScope : await available(async () => {
      const [contexts, releaseRisks] = await Promise.all([
         getAuthorizedResourceContexts(user, resourceIds),
         canPlanResources ? getAuthorizedReleaseBenchRisks(user, resourceIds) : Promise.resolve(new Map<number, ResourceReleaseRef>()),
      ]);
      addResourceAttentionItems(items, contexts, releaseRisks);
   }, "Resource attention could not be loaded.");
   const performanceResult = !SCORING_ENABLED ? { status: "AVAILABLE" as const, data: undefined } : performanceScope.status === "UNAVAILABLE" ? performanceScope : await available(async () => {
      const summaries = await getAuthorizedPerformanceSummaries(user, performanceIds);
      addPerformanceAttentionItems(items, summaries);
   }, "Performance attention could not be loaded.");
   const demandResult: ModuleAvailability<void> = hasCapability(user, "canViewDemandAnalytics") || hasCapability(user, "canViewAllRequests") || hasCapability(user, "canManageRequests")
      ? await available(async () => addDemandAttentionItems(items, await getDemandStats()), "Demand attention could not be loaded.")
      : { status: "AVAILABLE", data: undefined };
   const approvalsResult = await available(async () => {
      const pendingApprovals = SCORING_ENABLED ? await prisma.weeklyScore.count({ where: { status: "PENDING", currentApproverId: user.id } }) : 0;
      addApprovalAttentionItems(items, pendingApprovals);
      // F3: only genuinely actionable leave items — requests waiting for THIS user's decision.
      if (!scopeUserIds) addLeaveApprovalAttentionItems(items, await prisma.leaveRequest.findMany({
         where: { approverId: user.id, status: "PENDING" },
         select: { id: true, startDate: true, endDate: true, startPortion: true, endPortion: true, submittedAt: true, user: { select: userRef } },
         orderBy: { startDate: "asc" },
         take: 100,
      }));
   }, "Approval attention could not be loaded.");

   // F4: owner-specific workflow items (scoring due, request decisions, project leadership). Personal centre only.
   const workflowResult: ModuleAvailability<void> = scopeUserIds ? { status: "AVAILABLE", data: undefined } : await available(async () => {
      await addWorkflowAttentionItems(items, user);
   }, "Workflow attention could not be loaded.");

   // Sort by severity
   const critical = items.filter((i) => i.severity === "CRITICAL").sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
   const warnings = items.filter((i) => i.severity === "WARNING").sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
   const info = items.filter((i) => i.severity === "INFO").sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));

   return {
      status: compositionStatus([resourceResult, performanceResult, demandResult, approvalsResult, workflowResult]),
      availability: {
         resource: resourceResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : resourceResult,
         performance: performanceResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : performanceResult,
         demand: demandResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : demandResult,
         approvals: approvalsResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : approvalsResult,
         workflow: workflowResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : workflowResult,
      },
      critical, warnings, info, total: items.length,
   };
}

function addResourceAttentionItems(items: AttentionItem[], contexts: Map<number, ResourceContext>, releaseRisks: Map<number, ResourceReleaseRef>) {
   const today = localCalendarDay();
   const releaseHorizon = addCalendarDays(today, 30);
   for (const [userId, ctx] of contexts) {

         // Overallocation
         if (ctx.allocationStatus === "OVERALLOCATED") {
            items.push({
               id: `resource-overallocated-${userId}`,
               sourceModule: "RESOURCE",
               category: "RESOURCE",
               subjectType: "USER",
               subjectId: userId,
               subjectName: ctx.fullName,
               title: `${ctx.fullName} is overallocated`,
               description: `Currently allocated at ${ctx.totalAllocation}% across ${ctx.currentAssignments.length} projects.`,
               severity: "WARNING",
               actionUrl: `/resources/${userId}`,
            });
         }

         // Release without next assignment
         const release = releaseRisks.get(userId);
         if (release && release.releaseDate >= today && release.releaseDate <= releaseHorizon) {
            // A release only creates a bench risk when the complete assignment
            // set is empty at the release boundary; do not infer from the one
            // outgoing assignment because a replacement may already be planned.
               items.push({
                  id: `resource-release-bench-${userId}`,
                  sourceModule: "RESOURCE",
                  category: "RESOURCE",
                  subjectType: "USER",
                  subjectId: userId,
                  subjectName: ctx.fullName,
                  title: `${ctx.fullName} releases soon with no next assignment`,
                  description: `${release.projectName} (${release.allocationPercentage}%) releases on ${release.releaseDate.toLocaleDateString()}. Will become Bench.`,
                  severity: "INFO",
                  date: release.releaseDate,
                  actionUrl: `/resources/${userId}`,
               });
         }
   }
}

function addPerformanceAttentionItems(items: AttentionItem[], summaries: Map<number, PerformanceSummary>) {
      for (const [userId, summary] of summaries) {
         const status = summary.warningStatus;
         if (status === "REVIEW_TRIGGERED") {
            items.push({
               id: `perf-review-triggered-${userId}`,
               sourceModule: "PERFORMANCE",
               category: "WARNING",
               subjectType: "USER",
               subjectId: userId,
               title: `Performance review triggered`,
               description: `Performance has been below threshold for consecutive periods.`,
               severity: "CRITICAL",
               actionUrl: `/performance/360/${userId}`,
            });
         } else if (status === "CAUTION") {
            items.push({
               id: `perf-caution-${userId}`,
               sourceModule: "PERFORMANCE",
               category: "WARNING",
               subjectType: "USER",
               subjectId: userId,
               title: `Performance caution`,
               description: `Resource is approaching performance review threshold.`,
               severity: "WARNING",
               actionUrl: `/performance/360/${userId}`,
            });
         }
      }
}

function addDemandAttentionItems(items: AttentionItem[], stats: Awaited<ReturnType<typeof getDemandStats>>) {
      if (stats.criticalRequests > 0) {
         items.push({
            id: "demand-critical",
            sourceModule: "DEMAND",
            category: "DEMAND",
            subjectType: "REQUEST",
            title: `${stats.criticalRequests} critical resource request${stats.criticalRequests > 1 ? "s" : ""}`,
            description: `Critical priority resource demand awaiting fulfillment.`,
            severity: "CRITICAL",
            actionUrl: "/admin/resource-demand",
         });
      }
      if (stats.unmetDemand > 0) {
         items.push({
            id: "demand-unmet",
            sourceModule: "DEMAND",
            category: "DEMAND",
            subjectType: "REQUEST",
            title: `${stats.unmetDemand} unmet resource demand`,
            description: `Total headcount of unfulfilled resource requests.`,
            severity: "WARNING",
            actionUrl: "/admin/resource-demand",
         });
      }
}

function addApprovalAttentionItems(items: AttentionItem[], pendingApprovals: number) {
      if (pendingApprovals > 0) {
         items.push({
            id: "approval-performance",
            sourceModule: "PERFORMANCE",
            category: "APPROVAL",
            subjectType: "REVIEW",
            title: `${pendingApprovals} performance review${pendingApprovals > 1 ? "s" : ""} awaiting your approval`,
            description: `Submitted performance reviews require your decision.`,
            severity: "WARNING",
            actionUrl: "/approvals",
         });
      }
}

const LEAVE_URGENT_DAYS = 3;

/** Leave requests starting within three days are WARNINGs (one each); the rest collapse into one INFO. */
export function addLeaveApprovalAttentionItems(
   items: AttentionItem[],
   pending: { id: number; startDate: Date; endDate: Date; startPortion: LeavePortionValue; endPortion: LeavePortionValue; submittedAt: Date; user: { id: number; fullName: string } }[],
) {
   const urgentBefore = addCalendarDays(localCalendarDay(), LEAVE_URGENT_DAYS).getTime();
   const later: typeof pending = [];
   for (const request of pending) {
      if (request.startDate.getTime() <= urgentBefore) {
         items.push({
            id: `leave-approval-${request.id}`,
            sourceModule: "LEAVE",
            category: "APPROVAL",
            subjectType: "USER",
            subjectId: request.user.id,
            subjectName: request.user.fullName,
            title: `${request.user.fullName}'s leave starts soon and needs your decision`,
            description: `Requested ${formatLeaveRange(request)}.`,
            severity: "WARNING",
            date: request.submittedAt,
            actionUrl: "/leave/approvals",
         });
      } else later.push(request);
   }
   if (later.length > 0) {
      items.push({
         id: "leave-approvals-pending",
         sourceModule: "LEAVE",
         category: "APPROVAL",
         subjectType: "USER",
         title: `${later.length} leave request${later.length > 1 ? "s" : ""} awaiting your decision`,
         description: "People who report to you are waiting for a leave decision.",
         severity: "INFO",
         actionUrl: "/leave/approvals",
      });
   }
}

// ─── F4 workflow items: each has one clear owner and one clear action ───

export async function addWorkflowAttentionItems(items: AttentionItem[], user: UserWithRole) {
   // Performance: reviews this person owns and still has to score (or that were sent back).
   if (SCORING_ENABLED && hasCapability(user, "canViewPerformanceDetail")) {
      const period = await findCurrentReviewPeriod(new Date()).catch(() => null);
      if (period) {
         const { rows } = await getScoringWork(user.id, period);
         const due = rows.filter((row) => row.score === null || row.score.status === "REJECTED");
         if (due.length > 0) {
            items.push({
               id: "performance-scoring-due",
               sourceModule: "PERFORMANCE", category: "PERFORMANCE", subjectType: "REVIEW",
               title: `${due.length} review${due.length > 1 ? "s" : ""} waiting for your scoring`,
               description: `${period.label}: ${due.slice(0, 3).map((row) => row.fullName).join(", ")}${due.length > 3 ? ` and ${due.length - 3} more` : ""}.`,
               severity: "WARNING", date: period.endDate, actionUrl: "/team",
            });
         }
      }
   }

   // Resource: new requests and proposed candidates need a Resource Manager's decision.
   if (hasCapability(user, "canManageRequests") || hasCapability(user, "canViewAllRequests")) {
      const [fresh, proposed] = await Promise.all([
         prisma.resourceRequest.count({ where: { status: "REQUESTED" } }),
         prisma.resourceRequestCandidate.count({ where: { status: { in: ["PROPOSED", "SELECTED"] }, resourceRequest: { status: { in: ["REQUESTED", "UNDER_REVIEW", "PARTIALLY_FULFILLED"] } } } }),
      ]);
      if (fresh > 0) items.push({ id: "resource-requests-new", sourceModule: "RESOURCE", category: "RESOURCE", subjectType: "REQUEST", title: `${fresh} new resource request${fresh > 1 ? "s" : ""} waiting for review`, description: "Requests have been submitted and nobody has picked them up yet.", severity: "WARNING", actionUrl: "/admin/resource-demand" });
      if (proposed > 0) items.push({ id: "resource-candidates-decision", sourceModule: "RESOURCE", category: "RESOURCE", subjectType: "REQUEST", title: `${proposed} proposed candidate${proposed > 1 ? "s" : ""} awaiting an allocation decision`, description: "Allocate or reject the proposed candidates on open requests.", severity: "INFO", actionUrl: "/admin/resource-demand" });
   }

   // Project leadership: grouped, and only for people who can act on it.
   if (canViewReadiness(user)) {
      const readiness = await getProjectReadiness();
      const canFixLeadership = hasCapability(user, "canManageProjectTeams") || hasCapability(user, "canEditProjects");
      const canBackfill = hasCapability(user, "canEditAssignment");
      const leadershipBlocked = readiness.filter((row) => row.blockers.some((b) => b.code === "MISSING_DEVELOPMENT_MANAGER" || b.code === "NO_TEAM_LEAD" || b.code === "TOO_MANY_TEAM_LEADS"));
      if (canFixLeadership && leadershipBlocked.length > 0) {
         items.push({
            id: "project-leadership-incomplete", sourceModule: "PROJECT", category: "RESOURCE", subjectType: "PROJECT",
            title: `${leadershipBlocked.length} project${leadershipBlocked.length > 1 ? "s" : ""} with incomplete leadership`,
            description: `${leadershipBlocked.slice(0, 4).map((row) => row.name).join(", ")}${leadershipBlocked.length > 4 ? "…" : ""} need a Development Manager and one to five Team Leads.`,
            severity: "WARNING", actionUrl: "/admin/project-readiness",
         });
      }
      const missing = readiness.reduce((sum, row) => sum + row.missingTeamLeadAssignments, 0);
      if (canBackfill && missing > 0) {
         const projects = readiness.filter((row) => row.missingTeamLeadAssignments > 0).length;
         items.push({
            id: "assignments-missing-team-lead", sourceModule: "PROJECT", category: "RESOURCE", subjectType: "PROJECT",
            title: `${missing} assignment${missing > 1 ? "s" : ""} cannot be scored: no responsible Team Lead`,
            description: `Across ${projects} project${projects > 1 ? "s" : ""}. Choose the responsible Team Lead for each assignment.`,
            severity: "CRITICAL", actionUrl: "/admin/project-readiness",
         });
      }
   }
}
