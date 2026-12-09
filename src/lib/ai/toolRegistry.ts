import { SCORING_ENABLED, isScoringCapability } from "@/lib/features";
import { userRef } from "@/lib/selects";
// XD Resource Portal AI Tool Registry — controlled functions the LLM may invoke.
// Every tool enforces permissions before returning data.
/* eslint-disable @typescript-eslint/no-explicit-any */

import "server-only";
import type { AIToolDefinition, AIToolResult } from "./provider";
import type { UserWithRole } from "@/lib/auth";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { getPerformanceScope, getResourceScope } from "@/lib/authorization";
import { getAccessibleProjectIds } from "@/lib/projectScope";

export interface AIToolContext {
   user: UserWithRole;
   projectId?: number;
}

export interface AITool {
   name: string;
   description: string;
   inputSchema: Record<string, unknown>;
   requiredCapabilities: string[];
   /** The handler applies its own row-level authorization (e.g. Leave visibility), so the generic Resource/Project scope checks are skipped. */
   selfAuthorizing?: boolean;
   handler: (args: Record<string, unknown>, context: AIToolContext) => Promise<unknown>;
}

function hasCapabilities(user: UserWithRole, capabilities: string[]): boolean {
   return capabilities.every((c) => hasCapability(user, c as any));
}

function minimizeUser(user: any): Record<string, unknown> {
   return {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      role: user.role?.name ?? null,
      department: user.department?.name ?? null,
      manager: user.reportsTo?.fullName ?? null,
   };
}

export const AI_TOOLS: AITool[] = [
   {
      name: "searchResources",
      description: "Search for resources by name, department, role, skill, availability, or allocation.",
      inputSchema: {
         type: "object",
         properties: {
            name: { type: "string", description: "Resource name (partial match)" },
            department: { type: "string", description: "Department name" },
            role: { type: "string", description: "Employee role name" },
            skill: { type: "string", description: "Skill name" },
            availableOnly: { type: "boolean", description: "Only show resources with available capacity" },
            limit: { type: "number", description: "Max results (default 20)" },
         },
      },
      requiredCapabilities: ["canViewResources", "canUseAIResourceQuery"],
      handler: async (args, ctx) => {
         const { searchResources } = await import("@/lib/resourceCandidateScoring");
         const roleId = args.role ? await resolveRoleId(args.role as string) : undefined;
         const skillId = args.skill ? await resolveSkillId(args.skill as string) : undefined;
         const departmentId = args.department ? await resolveDepartmentId(args.department as string) : undefined;
         if ((args.role && !roleId) || (args.skill && !skillId) || (args.department && !departmentId)) return [];
         const users = await searchResources({
            name: args.name as string,
            departmentId,
            roleId,
            skillId,
            availableOnly: args.availableOnly as boolean,
         });
         const scope = new Set(await getResourceScope(ctx.user));
         return (users as Record<string, unknown>[]).filter((u) => scope.has(Number(u.id))).slice(0, (args.limit as number) || 20).map((u: Record<string, unknown>) => ({
            id: u.id,
            fullName: u.fullName,
            role: u.roleName,
            department: u.departmentName,
            currentAllocation: `${u.currentAllocation}%`,
            availableCapacity: `${u.availableCapacity}%`,
         }));
      },
   },

   {
      name: "getResourceDetails",
      description: "Get detailed information about a specific resource including projects, allocation and skills.",
      inputSchema: {
         type: "object",
         properties: { userId: { type: "number", description: "User ID" } },
         required: ["userId"],
      },
      requiredCapabilities: ["canViewResources", "canUseAIResourceQuery"],
      handler: async (args, ctx) => {
         const { prisma } = await import("@/lib/prisma");
         const { computeTotalAllocation } = await import("@/lib/resourceAllocationMath");
         const { getAuthorizedPerformanceSummary } = await import("@/lib/performance/public");
         const user = await prisma.user.findUnique({
            where: { id: args.userId as number },
            include: { role: true, department: true, reportsTo: { select: { fullName: true } }, projectAssignments: { where: { status: { notIn: ["CANCELLED", "RELEASED"] } }, include: { project: { select: { id: true, name: true } } } } },
         });
         if (!user) return { error: "User not found" };
         const today = new Date();
         const allocation = computeTotalAllocation(
            (user as any).projectAssignments.map((a: any) => ({ allocationPercentage: a.allocationPercentage, startDate: a.startDate, plannedReleaseDate: a.plannedReleaseDate, actualReleaseDate: a.actualReleaseDate, status: a.status })),
            today,
         );
         const performance = await getAuthorizedPerformanceSummary(ctx.user, user.id);
         return { profile: minimizeUser(user), currentAllocation: `${allocation}%`, availableCapacity: `${Math.max(0, 100 - allocation)}%`, kpiStatus: performance?.warningStatus ?? null };
      },
   },

   {
      name: "getBenchResources",
      description: "Get resources on the bench (0% allocation) for a given horizon.",
      inputSchema: {
         type: "object",
         properties: { horizon: { type: "string", enum: ["TODAY", "7_DAYS", "30_DAYS", "60_DAYS", "90_DAYS"] } },
      },
      requiredCapabilities: ["canViewBench", "canViewResources", "canUseAIResourceQuery"],
      handler: async (args, ctx) => {
         const { getForecastUsers } = await import("@/lib/resourceForecastServer");
         const { calculateFutureBench, getHorizonDate } = await import("@/lib/resourceForecast");
         const { getSkillsMap } = await import("@/lib/resourceForecastServer");
         const scope = new Set(await getResourceScope(ctx.user));
         const users = (await getForecastUsers()).filter((user: any) => scope.has(user.userId));
         const skillsMap = await getSkillsMap();
         const horizon = (args.horizon as any) || "TODAY";
         const effectiveDate = getHorizonDate(horizon);
         const bench = calculateFutureBench(users, effectiveDate, skillsMap);
         return bench.map((b: any) => ({ id: b.userId, fullName: b.fullName, currentProject: b.currentProject, skills: b.skills.join(", ") || "None" }));
      },
   },

   {
      name: "getUpcomingReleases",
      description: "Get upcoming scheduled releases within a horizon.",
      inputSchema: {
         type: "object",
         properties: { horizon: { type: "string", enum: ["7_DAYS", "30_DAYS", "60_DAYS", "90_DAYS"] } },
      },
      requiredCapabilities: ["canViewResources", "canUseAIResourceQuery"],
      handler: async (args, ctx) => {
         const { getUpcomingReleases } = await import("@/lib/resourceReleases");
         const days = args.horizon === "7_DAYS" ? 7 : args.horizon === "60_DAYS" ? 60 : args.horizon === "90_DAYS" ? 90 : 30;
         const scope = new Set(await getResourceScope(ctx.user));
         const releases = (await getUpcomingReleases(days)).filter((release: any) => scope.has(release.userId));
         return releases.map((r: any) => ({ resource: r.user.fullName, project: r.project.name, allocation: `${r.allocationPercentage}%`, releaseDate: r.plannedReleaseDate?.toISOString().slice(0, 10) }));
      },
   },

   {
      name: "searchProjects",
      description: "Search projects by name or status.",
      inputSchema: {
         type: "object",
         properties: { name: { type: "string" }, status: { type: "string" }, limit: { type: "number" } },
      },
      requiredCapabilities: ["canViewProjects", "canUseAIProjectQuery"],
      handler: async (args) => {
         const { prisma } = await import("@/lib/prisma");
         const projects = await prisma.project.findMany({
            where: { ...(args.name ? { name: { contains: args.name as string } } : {}), ...(args.status ? { status: args.status as any } : {}) },
            include: { projectManager: { select: { fullName: true } }, _count: { select: { assignments: true } } },
            take: (args.limit as number) || 20,
         });
         return projects.map((p: any) => ({ id: p.id, name: p.name, status: p.status, manager: p.projectManager?.fullName ?? null, resources: p._count.assignments }));
      },
   },

   {
      name: "getProjectDetails",
      description: "Get project details including resources, teams, and allocations.",
      inputSchema: {
         type: "object",
         properties: { projectId: { type: "number" } },
         required: ["projectId"],
      },
      requiredCapabilities: ["canViewProjects", "canUseAIProjectQuery"],
      handler: async (args, ctx) => {
         // Relationship-based visibility (F1): the actor only sees the resources they may see on this project.
         const { getProjectViewForActor } = await import("@/lib/projectAccess");
         const view = await getProjectViewForActor(ctx.user, args.projectId as number);
         if (!view) return { error: "Project not found, or you are not allowed to see it." };
         return {
            id: view.project.id, name: view.project.name, code: view.project.projectCode, status: view.project.status,
            developmentManager: view.developmentManager?.fullName ?? null,
            teamLeads: view.teamLeads.map((lead) => lead.fullName),
            assignments: view.assignments.map((a) => ({
               name: a.fullName, role: a.projectRole, teamLead: a.teamLeadName, allocation: `${a.allocationPercentage}%`,
               status: a.status, shared: a.isShared, starts: a.startDate.toISOString().slice(0, 10),
               plannedRelease: a.plannedReleaseDate ? a.plannedReleaseDate.toISOString().slice(0, 10) : null,
            })),
         };
      },
   },

   {
      name: "getOpenResourceRequests",
      description: "Get open resource requests with optional filters.",
      inputSchema: {
         type: "object",
         properties: { project: { type: "string" }, priority: { type: "string" }, status: { type: "string" } },
      },
      requiredCapabilities: ["canViewAllRequests", "canViewResources", "canUseAIDemandQuery"],
      handler: async (args) => {
         const { prisma } = await import("@/lib/prisma");
         const requests = await prisma.resourceRequest.findMany({
            where: { status: args.status ? (args.status as any) : { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] }, ...(args.priority ? { priority: args.priority as any } : {}), ...(args.project ? { project: { name: { contains: args.project as string } } } : {}) },
            include: { project: { select: { name: true } }, requiredStaffRole: { select: { name: true } }, _count: { select: { assignments: true } } },
            orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
            take: 50,
         });
         return requests.map((r: any) => ({ id: r.id, project: r.project.name, role: r.requiredStaffRole?.name ?? null, resources: r.numberOfResources, filled: r._count.assignments, priority: r.priority, status: r.status }));
      },
   },

   {
      name: "getRoleCapacityGaps",
      description: "Get supply vs demand gaps by employee role for a forecast horizon.",
      inputSchema: {
         type: "object",
         properties: { horizon: { type: "string", enum: ["TODAY", "7_DAYS", "30_DAYS", "60_DAYS", "90_DAYS"] } },
      },
      requiredCapabilities: ["canViewForecast", "canViewDemandAnalytics", "canUseAIForecastQuery"],
      handler: async (args) => {
         const { getFullForecast } = await import("@/lib/resourceForecastServer");
         const forecast = await getFullForecast((args.horizon as any) || "30_DAYS");
         return forecast.roleGaps.map((g: any) => ({ role: g.roleName, available: `${g.availableCapacity}%`, demand: `${g.demand}%`, gap: `${g.gap}%`, headcountGap: g.headcountGap }));
      },
   },

   {
      name: "getFutureOverallocation",
      description: "Detect future overlapping assignments exceeding 100%.",
      inputSchema: {
         type: "object",
         properties: { horizon: { type: "string", enum: ["30_DAYS", "60_DAYS", "90_DAYS"] } },
      },
      requiredCapabilities: ["canViewForecast", "canViewCapacity", "canUseAIForecastQuery"],
      handler: async (args) => {
         const { getFullForecast } = await import("@/lib/resourceForecastServer");
         const forecast = await getFullForecast((args.horizon as any) || "30_DAYS");
         return forecast.futureConflicts.map((c: any) => ({ resource: c.fullName, period: c.period, allocation: `${c.totalAllocation}%`, excess: `${c.excess}%` }));
      },
   },

   {
      name: "getProjectReleaseRisk",
      description: "Get projects with significant upcoming capacity reductions.",
      inputSchema: {
         type: "object",
         properties: { horizon: { type: "string", enum: ["30_DAYS", "60_DAYS", "90_DAYS"] } },
      },
      requiredCapabilities: ["canViewForecast", "canViewCapacity", "canUseAIForecastQuery"],
      handler: async (args) => {
         const { getFullForecast } = await import("@/lib/resourceForecastServer");
         const forecast = await getFullForecast((args.horizon as any) || "30_DAYS");
         return forecast.projectRisks.map((r: any) => ({ project: r.projectName, releasing: `${r.releasingCapacity}%`, reduction: `${r.reductionPercent}%`, highRisk: r.isHighRisk }));
      },
   },

    {
       name: "getCandidatesForRequest",
       description: "Get deterministic candidate matches for a resource request.",
       inputSchema: {
          type: "object",
          properties: { resourceRequestId: { type: "number" } },
          required: ["resourceRequestId"],
       },
       requiredCapabilities: ["canViewResources", "canProposeCandidates", "canUseAIResourceQuery"],
       handler: async (args, ctx) => {
          const { prisma } = await import("@/lib/prisma");
          const request = await prisma.resourceRequest.findUnique({ where: { id: args.resourceRequestId as number }, select: { requestedByUserId: true, status: true, projectTeam: { select: { teamLeadUserId: true } } } });
          if (!request) return { error: "Resource request not found" };
          const { canProposeToRequest } = await import("@/lib/requestVisibility");
          if (!canProposeToRequest(ctx.user, request)) return { error: "You do not have permission to access this request." };
          const { scoreCandidatesForRequest } = await import("@/lib/resourceCandidateScoring");
          const scored = await scoreCandidatesForRequest(args.resourceRequestId as number);
          return scored.slice(0, 5).map((c: any) => ({ name: c.fullName, skillMatch: `${c.skillMatch.skillMatchPercentage}%`, availability: `${c.availability.availableCapacity}%`, overallScore: `${c.score.overall}%`, approvedLeaveInWindow: c.leaveConflicts.map((span: any) => span.label), missingRequired: c.skillMatch.requiredSkillsMissing?.map((s: any) => s.skillName).join(", ") || null }));
       },
    },

    // ─── Leave & Availability (read-only; authorized, no reasons, no leave types) ───

    {
       name: "getLeaveToday",
       description: "Who is on approved leave today (or on a given date) among the people the user is allowed to see. Use for 'who is on leave today?'.",
       inputSchema: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD, default today" } } },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (args, ctx) => {
          const { listAuthorizedLeaveInRange } = await import("@/lib/leave/public");
          const date = typeof args.date === "string" ? args.date : undefined;
          return listAuthorizedLeaveInRange(ctx.user, { from: date, to: date });
       },
    },
    {
       name: "getPersonAvailability",
       description: "Is a person available on a date? Provide userId or name (and optionally date YYYY-MM-DD). Answers Available / Partial / On leave / Inactive.",
       inputSchema: { type: "object", properties: { userId: { type: "number" }, name: { type: "string" }, date: { type: "string" } } },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (args, ctx) => {
          const { getAuthorizedAvailability, findAuthorizedUserByName } = await import("@/lib/leave/public");
          let userId = typeof args.userId === "number" ? args.userId : null;
          if (userId === null && typeof args.name === "string") {
             const matches = await findAuthorizedUserByName(ctx.user, args.name);
             if (matches.length !== 1) return { error: matches.length === 0 ? "No visible person matches that name." : "More than one person matches; be more specific.", matches: matches.map((m) => m.fullName) };
             userId = matches[0].id;
          }
          if (userId === null) return { error: "Provide a userId or a name." };
          const result = await getAuthorizedAvailability(ctx.user, userId, typeof args.date === "string" ? args.date : undefined);
          return result ?? { error: "You do not have permission to see that person's availability." };
       },
    },
    {
       name: "getUnavailableNextWeek",
       description: "Who has approved leave in a date range (default: the next 7 days) among the people the user may see. Optionally limited to one project's resources.",
       inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, projectId: { type: "number" } } },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (args, ctx) => {
          const { listAuthorizedLeaveInRange } = await import("@/lib/leave/public");
          return listAuthorizedLeaveInRange(ctx.user, { from: typeof args.from === "string" ? args.from : undefined, to: typeof args.to === "string" ? args.to : undefined, projectId: typeof args.projectId === "number" ? args.projectId : undefined });
       },
    },
    {
       name: "getMyUpcomingLeave",
       description: "The requesting user's own upcoming pending and approved leave.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (_args, ctx) => {
          const { getMyUpcomingLeave } = await import("@/lib/leave/public");
          return getMyUpcomingLeave(ctx.user);
       },
    },

    // ─── F4: operational readiness and scoring work (read-only, self-authorizing) ───

    {
       name: "getProjectLeadershipReadiness",
       description: "Which projects are READY or BLOCKED for operations: missing Development Manager, no Team Lead, or assignments with no responsible Team Lead. Use for 'which projects are missing leadership setup?'.",
       inputSchema: { type: "object", properties: { onlyBlocked: { type: "boolean", description: "Only list BLOCKED projects (default true)" } } },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (args, ctx) => {
          const { canViewReadiness } = await import("@/lib/project/readinessAccess");
          if (!canViewReadiness(ctx.user)) return { error: "You do not have permission to see project readiness." };
          const { getProjectReadiness } = await import("@/lib/project/readiness");
          const rows = await getProjectReadiness();
          const onlyBlocked = args.onlyBlocked !== false;
          return rows.filter((row) => !onlyBlocked || row.state === "BLOCKED").map((row) => ({
             project: `${row.name} (${row.projectCode})`, state: row.state,
             developmentManager: row.developmentManager?.fullName ?? null, teamLeads: row.teamLeads.map((lead) => lead.fullName),
             blockers: row.blockers.map((blocker) => blocker.message), assignmentsMissingTeamLead: row.missingTeamLeadAssignments,
          }));
       },
    },
    {
       name: "getMyScoringWork",
       description: "The reviews the requesting user must score in the current review period (their own scoring ownership), and any ownership problems.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canUseAI", "canViewPerformanceDetail"],
       selfAuthorizing: true,
       handler: async (_args, ctx) => {
          const { findCurrentReviewPeriod } = await import("@/lib/scoring");
          const period = await findCurrentReviewPeriod(new Date());
          if (!period) return { periodOpen: false, message: "No open review period contains today." };
          const { getScoringWork } = await import("@/lib/performance/scoringQueue");
          const { rows, problems } = await getScoringWork(ctx.user.id, period);
          return {
             period: period.label,
             waitingForYourScore: rows.filter((row) => row.score === null || row.score.status === "REJECTED").map((row) => ({ name: row.fullName, why: row.reason })),
             ownershipProblems: problems.map((problem) => ({ name: problem.fullName, problem: problem.message })),
          };
       },
    },

    {
       name: "getMyPerformance",
       description: "The requesting user's own current Performance score, trend and status. Use for 'what is my current Performance score?'.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (_args, ctx) => {
          const { getAuthorizedPerformanceSummary } = await import("@/lib/performance/public");
          const summary = await getAuthorizedPerformanceSummary(ctx.user, ctx.user.id);
          if (!summary) return { error: "Your Performance data is not available." };
          // A recorded score of 0 is a real score. The trend needs two approved scores, so say that instead of "no data".
          return {
             currentScore: summary.currentScore === null ? "No approved score yet" : `${summary.currentScore}%`,
             approvedScoresOnRecord: summary.weeklyTrend.length,
             trend: summary.trend === "no_data" ? "not enough history for a trend (needs two approved scores)" : summary.trend,
             warningStatus: summary.warningStatus ?? "none",
          };
       },
    },
    {
       name: "getMyAttention",
       description: "What needs the requesting user's attention now (their own decisions, scoring, approvals, leave approvals, project leadership if they own it). Use for 'what requires my attention?'.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (_args, ctx) => {
          const { getAttentionCentre } = await import("@/lib/insights/attentionCentre");
          const centre = await getAttentionCentre(ctx.user);
          const unavailable = Object.entries(centre.availability).filter(([, part]) => part.status === "UNAVAILABLE").map(([module]) => module);
          return {
             status: centre.status,
             unavailableModules: unavailable,
             items: [...centre.critical, ...centre.warnings, ...centre.info].slice(0, 15).map((item) => ({ severity: item.severity, title: item.title, description: item.description })),
          };
       },
    },
    {
       name: "getSharedResources",
       description: "Who is shared across projects (two or more effective assignments today), with projects and allocations. Shared is derived from assignments, never from leave.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canViewResources", "canUseAIResourceQuery"],
       handler: async (_args, ctx) => {
          const { resolveEffectiveResourceContexts } = await import("@/lib/resource/effectiveContext");
          const scope = await getResourceScope(ctx.user);
          const contexts = await resolveEffectiveResourceContexts(scope.slice(0, 2000), new Date());
          const shared = [...contexts.values()].filter((context) => context.isShared);
          const { prisma } = await import("@/lib/prisma");
          const names = new Map((await prisma.user.findMany({ where: { id: { in: shared.map((context) => context.userId) } }, select: userRef })).map((user) => [user.id, user.fullName]));
          return shared.map((context) => ({ name: names.get(context.userId) ?? `User ${context.userId}`, totalAllocation: `${context.totalAllocation}%`, projects: context.assignments.map((assignment) => `${assignment.projectName} (${assignment.allocationPercentage}%)`) }));
       },
    },

    // ─── Cross-Module Composition Tools ───

    {
       name: "getPerson360",
       description: "Get a complete 360-degree view of a person including their resource allocation, skills, performance, and project history. Use when asked 'Tell me everything about [person]' or similar comprehensive questions.",
       inputSchema: {
          type: "object",
          properties: { userId: { type: "number", description: "User ID" } },
          required: ["userId"],
       },
       requiredCapabilities: ["canViewResources", "canUseAIResourceQuery", "canUseAIPerformanceQuery"],
       handler: async (args, ctx) => {
          const { getAuthorizedResourceContext, getAuthorizedResourceHistory } = await import("@/lib/resource/public");
          const { getAuthorizedPerformanceSummary } = await import("@/lib/performance/public");
          const { getAuthorizedUserSkills } = await import("@/lib/skill/public");

          const [resourceResult, performanceResult, skillsResult, historyResult] = await Promise.allSettled([
             getAuthorizedResourceContext(ctx.user, args.userId as number),
             getAuthorizedPerformanceSummary(ctx.user, args.userId as number),
             getAuthorizedUserSkills(ctx.user, args.userId as number),
             getAuthorizedResourceHistory(ctx.user, args.userId as number),
          ]);
          if (resourceResult.status === "rejected") return { status: "UNAVAILABLE", error: "Resource context is unavailable" };
          const resourceCtx = resourceResult.value;
          if (!resourceCtx) return { error: "User not found or outside authorized scope" };

          return {
             identity: { fullName: resourceCtx.fullName, role: resourceCtx.roleName, department: resourceCtx.departmentName },
             resource: {
                totalAllocation: `${resourceCtx.totalAllocation}%`,
                availableCapacity: `${resourceCtx.availableCapacity}%`,
                status: resourceCtx.allocationStatus,
                currentProjects: resourceCtx.currentAssignments.map((a: any) => `${a.projectName} (${a.allocationPercentage}%)`),
                upcomingReleases: resourceCtx.upcomingReleases.map((r: any) => `${r.projectName} releases ${r.releaseDate.toISOString().slice(0, 10)}`),
             },
             skills: skillsResult.status === "fulfilled"
                ? skillsResult.value.map((s: any) => `${s.skillName} (${s.proficiencyLevel}${s.isPrimary ? ", primary" : ""})`)
                : { status: "UNAVAILABLE" },
             performance: performanceResult.status === "rejected"
                ? { status: "UNAVAILABLE" }
                : performanceResult.value ? {
                   currentScore: performanceResult.value.currentScore === null ? "No data" : `${performanceResult.value.currentScore}%`,
                   trend: performanceResult.value.trend,
                   warningStatus: performanceResult.value.warningStatus,
                } : "Performance data not available",
             projectHistory: historyResult.status === "fulfilled"
                ? historyResult.value.filter((h: any) => h.status === "RELEASED").slice(0, 5).map((h: any) => `${h.projectName} (${h.startDate.toISOString().slice(0, 10)} - ${h.endDate?.toISOString().slice(0, 10) || "ongoing"})`)
                : { status: "UNAVAILABLE" },
          };
       },
    },

    {
       name: "searchWorkforce",
       description: "Search workforce by allocation, available capacity, and Performance status.",
       inputSchema: {
          type: "object",
          properties: {
             allocationState: { type: "string", enum: ["BENCH", "PARTIALLY_AVAILABLE", "FULLY_ALLOCATED", "OVERALLOCATED"] },
             minAvailableCapacity: { type: "number" },
             performanceStatus: { type: "string", enum: ["ON_TRACK", "CAUTION", "REVIEW_TRIGGERED"] },
             limit: { type: "number", description: "Max results (default 20)" },
          },
       },
       requiredCapabilities: ["canViewResources", "canUseAIResourceQuery", "canUseAIPerformanceQuery"],
       handler: async (args, ctx) => {
          const { executeCrossModuleQuery } = await import("@/lib/insights/crossModuleAnalytics");
          const resourceScope = await getResourceScope(ctx.user);
          const performanceScope = await getPerformanceScope(ctx.user);
          const scopeUserIds = resourceScope.filter((id) => performanceScope.includes(id));
          const filters: any = {};
          if (args.allocationState) filters.allocationStates = [args.allocationState as any];
          if (args.minAvailableCapacity) filters.minAvailableCapacity = args.minAvailableCapacity as number;
          if (args.performanceStatus) filters.performanceStatuses = [args.performanceStatus as any];

          const { results, summary, status, availability } = await executeCrossModuleQuery(filters, scopeUserIds, ctx.user);
          if (!summary) return { status, availability, results: [] };
          return {
             status, availability,
             summary: { matching: summary.matchingResources, avgAllocation: `${summary.avgAllocation}%`, avgKpi: summary.avgKpi === null ? null : `${summary.avgKpi}%` },
             results: results.slice(0, (args.limit as number) || 20).map((r: any) => ({
                name: r.fullName, role: r.roleName, allocation: `${r.totalAllocation}%`, available: `${r.availableCapacity}%`,
                kpi: r.kpiScore === null ? null : `${r.kpiScore}%`, status: r.kpiWarningStatus, projects: r.currentProjects.map((p: any) => p.name).join(", "),
             })),
          };
       },
    },

    {
       name: "getTeamLead360",
       description: "Get the requesting Team Lead's own team status. Use for questions about my team.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canViewResources", "canUseAIResourceQuery", "canUseAIPerformanceQuery"],
       handler: async (args, ctx) => {
          const { getTeamLead360 } = await import("@/lib/insights/teamLead360");
          const result = await getTeamLead360(ctx.user as any);
          return result;
       },
    },

    {
       name: "getManagement360",
       description: "Get the organization-wide management summary including workforce, performance, demand, and attention items. Use for executive summaries.",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canViewForecast", "canViewCapacity", "canManagePerformance", "canUseAIForecastQuery", "canUseAIPerformanceQuery"],
       handler: async (_args, ctx) => {
          const { getManagement360 } = await import("@/lib/insights/management360");
          return await getManagement360(ctx.user as UserWithRole);
       },
    },

    {
       name: "getManagementAttention",
       description: "Get a prioritized list of management attention items from both Resource and Performance domains. Use when asked 'What needs my attention?'",
       inputSchema: { type: "object", properties: {} },
       requiredCapabilities: ["canViewForecast", "canViewResources", "canManagePerformance", "canUseAIForecastQuery", "canUseAIPerformanceQuery"],
       handler: async (_args, ctx) => {
          const { getManagement360 } = await import("@/lib/insights/management360");
          const { attentionItems, status } = await getManagement360(ctx.user as UserWithRole);
          const critical = attentionItems.filter((a: any) => a.severity === "CRITICAL");
          const warnings = attentionItems.filter((a: any) => a.severity === "WARNING");
          const info = attentionItems.filter((a: any) => a.severity === "INFO");
          return { critical, warnings, info, total: attentionItems.length, status };
       },
    },

    {
       name: "getSkillIntelligence",
       description: "Query skill supply and demand. Use for questions like 'Who has Java?' or 'Which skills are scarce?'",
       inputSchema: {
          type: "object",
          properties: {
             skillName: { type: "string", description: "Skill name to search for" },
             minProficiency: { type: "string", enum: ["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"] },
          },
       },
       requiredCapabilities: ["canViewResources", "canUseAIResourceQuery"],
       handler: async (args, ctx) => {
          const { searchUsersBySkill, getSkillSummary } = await import("@/lib/skill/public");
          if (args.skillName) {
             const users = await searchUsersBySkill({ skillName: args.skillName as string, minProficiency: args.minProficiency as any });
             const scope = new Set(await getResourceScope(ctx.user));
             const visibleUsers = users.filter((u: any) => scope.has(u.userId));
             return { skill: args.skillName, matchingUsers: visibleUsers.length, users: visibleUsers.slice(0, 10).map((u: any) => `${u.fullName} (${u.proficiencyLevel})`) };
          }
          if (!hasCapability(ctx.user, "canViewAllResources")) return { error: "Organization-wide skill summaries require broader Resource scope." };
          const summary = await getSkillSummary();
          const scarce = summary.filter((s: any) => s.expertCount <= 2).sort((a: any, b: any) => a.expertCount - b.expertCount);
          return { totalSkills: summary.length, scarceSkills: scarce.slice(0, 10).map((s: any) => `${s.skillName} (${s.expertCount} experts)`) };
       },
    },

    // ─── Org reporting hierarchy (read-only; the resolver, never raw Department/Project tables) ───

    {
       name: "getMyReportingAuthority",
       description: "Who the requesting user reports to right now -- their functional Department HOD, or (with a projectId) their Team Lead/DM/HOD on Development, or PM/HOP/HOD on PMO. Use for 'Who is my HOD?' or 'Who do I report to on <project>?'.",
       inputSchema: { type: "object", properties: { projectId: { type: "number", description: "Optional: resolve reporting authority for a specific project instead of the org-wide functional HOD" } } },
       requiredCapabilities: ["canUseAI"],
       selfAuthorizing: true,
       handler: async (args, ctx) => {
          const { resolveReportingAuthority, isReportingAuthorityError } = await import("@/lib/reporting/authority");
          const outcome = await resolveReportingAuthority({ userId: ctx.user.id, projectId: typeof args.projectId === "number" ? args.projectId : undefined });
          if (isReportingAuthorityError(outcome)) return { error: outcome.error === "NO_FUNCTIONAL_AUTHORITY" ? "Your department has no HOD configured." : "No reporting authority could be resolved for you on this project." };
          const { prisma } = await import("@/lib/prisma");
          const authority = await prisma.user.findUnique({ where: { id: outcome.authorityUserId }, select: { fullName: true } });
          return { authority: authority?.fullName ?? null, level: outcome.authorityLevel, type: outcome.authorityType, viaFallback: outcome.fallbackDepth > 0 };
       },
    },
    {
       name: "getReportingAuthorityFor",
       description: "Who a specific person (within your Resource scope) reports to -- functional Department HOD, or with a projectId, their Development/PMO project chain. Use for 'Who does <name> report to?'.",
       inputSchema: {
          type: "object",
          properties: { userId: { type: "number", description: "User ID" }, projectId: { type: "number", description: "Optional: resolve for a specific project" } },
          required: ["userId"],
       },
       requiredCapabilities: ["canUseAI", "canViewResources"],
       handler: async (args) => {
          const { resolveReportingAuthority, isReportingAuthorityError } = await import("@/lib/reporting/authority");
          const outcome = await resolveReportingAuthority({ userId: args.userId as number, projectId: typeof args.projectId === "number" ? args.projectId : undefined });
          if (isReportingAuthorityError(outcome)) return { error: outcome.error === "NO_FUNCTIONAL_AUTHORITY" ? "That person's department has no HOD configured." : "No reporting authority could be resolved for that person on this project." };
          const { prisma } = await import("@/lib/prisma");
          const authority = await prisma.user.findUnique({ where: { id: outcome.authorityUserId }, select: { fullName: true } });
          return { authority: authority?.fullName ?? null, level: outcome.authorityLevel, type: outcome.authorityType, viaFallback: outcome.fallbackDepth > 0 };
       },
    },
];

async function resolveRoleId(name: string): Promise<number | undefined> {
   const { prisma } = await import("@/lib/prisma");
   const role = await prisma.role.findUnique({ where: { name }, select: { id: true } });
   return role?.id;
}

async function resolveSkillId(name: string): Promise<number | undefined> {
   const { prisma } = await import("@/lib/prisma");
   const skill = await prisma.skill.findUnique({ where: { name }, select: { id: true } });
   return skill?.id;
}

async function resolveDepartmentId(name: string): Promise<number | undefined> {
   const { prisma } = await import("@/lib/prisma");
   const department = await prisma.department.findUnique({ where: { name }, select: { id: true } });
   return department?.id;
}

// ─── Validation ───

function validateToolRegistry(): void {
   const names = new Set<string>();
   for (const tool of AI_TOOLS) {
      if (names.has(tool.name)) {
         throw new Error(`Duplicate AI tool registered: ${tool.name}`);
      }
      names.add(tool.name);
   }
}

// Validate on module load
validateToolRegistry();

// ─── Row-level scope enforcement ───

async function enforceResourceScope(user: UserWithRole, targetUserId: number): Promise<boolean> {
   // Super Admin can access everything
   if (isSuperAdmin(user)) return true;
   // Users can always see themselves
   if (user.id === targetUserId) return true;
   // Admins with view all can see everyone
   if (hasCapability(user, "canViewAllResources")) return true;
   // Team Leads can see their direct reports
   return (await getResourceScope(user)).includes(targetUserId);
}

async function enforceProjectScope(user: UserWithRole, projectId: number): Promise<boolean> {
   if (isSuperAdmin(user)) return true;
   if (!hasCapability(user, "canViewProjects")) return false;
   // The capability is org-wide by default, but a UserProjectScope override narrows it to specific projects.
   const accessible = await getAccessibleProjectIds(user, { hasOrgWideDefault: true, includePM: true });
   return accessible === null || accessible.includes(projectId);
}

// ─── Execution ───

function scoringTool(tool: AITool): boolean {
   return /Performance|Scoring/.test(tool.name) || tool.requiredCapabilities.some(isScoringCapability);
}
function visibleToolResult(value: unknown): unknown {
   if (SCORING_ENABLED || !value || typeof value !== "object" || value instanceof Date) return value;
   if (Array.isArray(value)) return value.map(visibleToolResult);
   return Object.fromEntries(Object.entries(value).filter(([key]) => !["performance", "kpiStatus", "performanceStatus", "currentScore", "previousScore", "warningStatus", "weeklyTrend"].includes(key)).map(([key, item]) => [key, visibleToolResult(item)]));
}

export async function executeAITool(toolName: string, args: Record<string, unknown>, context: AIToolContext): Promise<AIToolResult> {
   const tool = AI_TOOLS.find((t) => t.name === toolName);
   if (tool && !SCORING_ENABLED && scoringTool(tool)) return { toolCallId: "", name: toolName, result: null, error: "This feature is currently unavailable." };
   if (!tool) return { toolCallId: "", name: toolName, result: null, error: `Unknown tool: ${toolName}` };
   const schema = tool.inputSchema as { properties?: Record<string, { type?: string; enum?: unknown[] }>; required?: string[] };
   const properties = schema.properties ?? {};
   for (const [key, value] of Object.entries(args)) {
      const definition = properties[key];
      if (!definition) return { toolCallId: "", name: toolName, result: null, error: `Unknown tool argument: ${key}` };
      if (definition.type && (definition.type === "number" ? (typeof value !== "number" || !Number.isFinite(value)) : typeof value !== definition.type)) {
         return { toolCallId: "", name: toolName, result: null, error: `Invalid type for tool argument: ${key}` };
      }
      if (definition.enum && !definition.enum.includes(value)) return { toolCallId: "", name: toolName, result: null, error: `Invalid value for tool argument: ${key}` };
      if (key === "limit" && (value as number) > 50) return { toolCallId: "", name: toolName, result: null, error: "Tool limit must be between 1 and 50" };
   }
   for (const key of schema.required ?? []) if (!(key in args)) return { toolCallId: "", name: toolName, result: null, error: `Missing required tool argument: ${key}` };

   // Permission check
   if (!isSuperAdmin(context.user) && !hasCapability(context.user, "canUseAI")) {
      return { toolCallId: "", name: toolName, result: null, error: "You do not have permission to use XD Resource Portal AI." };
   }
   if (!hasCapabilities(context.user, tool.requiredCapabilities)) {
      return { toolCallId: "", name: toolName, result: null, error: "You do not have permission to access this data." };
   }

   // Row-level scope check for resource-specific tools
   if (!tool.selfAuthorizing && args.userId && typeof args.userId === "number") {
      if (!(await enforceResourceScope(context.user, args.userId))) {
         return { toolCallId: "", name: toolName, result: null, error: "You do not have permission to access this resource." };
      }
   }
   if (!tool.selfAuthorizing && args.projectId && typeof args.projectId === "number") {
      if (!(await enforceProjectScope(context.user, args.projectId))) {
         return { toolCallId: "", name: toolName, result: null, error: "You do not have permission to access this project." };
      }
   }

   try {
      const result = await tool.handler(args, context);
      return { toolCallId: "", name: toolName, result: visibleToolResult(result) };
   } catch (error: unknown) {
      // Internal error text (database, stack, driver messages) never reaches the model or the user.
      console.error(`[AI] Tool ${toolName} failed:`, error);
      return { toolCallId: "", name: toolName, result: null, error: "The tool could not retrieve that data right now." };
   }
}

export function getToolDefinitions(user?: UserWithRole): AIToolDefinition[] {
   return AI_TOOLS.filter(t => (SCORING_ENABLED || !scoringTool(t)) && (!user || hasCapabilities(user, t.requiredCapabilities))).map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
}

export function getToolCount(): number {
   return AI_TOOLS.length;
}

export function getToolNames(): string[] {
   return AI_TOOLS.map((t) => t.name);
}
