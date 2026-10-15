/**
 * Cross-Module Analytics Service
 *
 * Composes data from Resource, Performance, Skill, and Project public contracts
 * to enable cross-module filtering and analysis.
 *
 * ARCHITECTURE: This is a COMPOSITION layer. It does NOT own business logic.
 * All filtering is performed by intersecting results from public services.
 */

import "server-only";
import { prisma } from "@/lib/prisma";
import { getAuthorizedPerformanceSummaries } from "@/lib/performance/public";
import { getAuthorizedResourceContexts } from "@/lib/resource/public";
import { getAuthorizedUserSkillsBatch } from "@/lib/skill/public";
import type { UtilizationStatus } from "@/generated/prisma/client";
import type { WarningStatus } from "@/lib/warnings";
import type { UserWithRole } from "@/lib/auth";
import { getPerformanceScope, getResourceScope } from "@/lib/authorization";
import { available, compositionStatus } from "@/lib/insights/availability";

// ─── Filter Types ───

export interface CrossModuleFilter {
   // Core
   departmentIds?: number[];
   staffRoleIds?: number[];
   managerIds?: number[];

   // Resource
   allocationStates?: ("BENCH" | "PARTIALLY_AVAILABLE" | "FULLY_ALLOCATED" | "OVERALLOCATED")[];
   minAllocation?: number;
   maxAllocation?: number;
   minAvailableCapacity?: number;
   availableOnly?: boolean;
   availabilityFrom?: Date;
   availabilityUntil?: Date;
   projectIds?: number[];
   projectTeamIds?: number[];
   teamLeadIds?: number[];
   upcomingReleaseFrom?: Date;
   upcomingReleaseUntil?: Date;
   benchOnly?: boolean;
   overallocatedOnly?: boolean;

   // Skill
   skillIds?: number[];
   minSkillProficiency?: string;
   primarySkillOnly?: boolean;

   // Performance
   performanceStatuses?: ("ON_TRACK" | "CAUTION" | "REVIEW_TRIGGERED" | "NO_DATA")[];
   minPerformanceScore?: number;
   maxPerformanceScore?: number;
   sortBy?: "name" | "allocation" | "availableCapacity" | "releaseDate" | "performanceScore" | "performanceTrend";
   sortDirection?: "asc" | "desc";
   page?: number;
   pageSize?: number;
}

export interface CrossModuleResult {
   userId: number;
   fullName: string;
   roleName: string | null;
   jobTitle: string | null;
   departmentName: string | null;
   totalAllocation: number;
   availableCapacity: number;
   allocationStatus: string;
   /** False for people outside the Project Delivery unit (no project is normal for them). */
   requiresProject: boolean;
   currentProjects: { id: number; teamId: number | null; name: string; allocation: number }[];
   upcomingRelease: { projectName: string; date: Date } | null;
   skills: { name: string; proficiency: string; isPrimary: boolean }[];
   kpiScore: number | null;
   kpiTrend: string | null;
   kpiWarningStatus: string | null;
   attentionFlags: string[];
}

export interface AnalyticsSummary {
   totalResources: number;
   matchingResources: number;
   avgAllocation: number;
   totalAvailableCapacity: number;
   benchCount: number;
   overallocatedCount: number;
   avgKpi: number | null;
   onTrackCount: number | null;
   cautionCount: number | null;
   reviewTriggeredCount: number | null;
}

export interface DepartmentAnalytics {
   departmentName: string;
   resources: number;
   avgAllocation: number;
   availableCapacity: number;
   avgKpi: number | null;
   onTrack: number;
   caution: number;
   reviewTriggered: number;
}

export interface RoleAnalytics {
   roleName: string;
   resources: number;
   avgAllocation: number;
   availableCapacity: number;
   avgKpi: number | null;
}

export interface ProjectAnalytics {
   projectName: string;
   resources: number;
   totalAllocation: number;
   availableCapacity: number;
   avgKpi: number | null;
   onTrack: number;
   caution: number;
   reviewTriggered: number;
}

// ─── Analytics Service ───

/**
 * Execute cross-module analytics query.
 * Composes data from Resource, Performance, Skill, and Project public contracts.
 */
export async function executeCrossModuleQuery(
   filters: CrossModuleFilter,
   scopeUserIds: number[],
   actor: UserWithRole,
): Promise<{
   status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
   availability: Record<"resource" | "performance" | "skills", { status: "AVAILABLE" } | { status: "UNAVAILABLE"; reason: string }>;
   results: CrossModuleResult[];
   summary: AnalyticsSummary | null;
   departmentBreakdown: DepartmentAnalytics[];
   roleBreakdown: RoleAnalytics[];
   projectBreakdown: ProjectAnalytics[];
   pagination: { page: number; pageSize: number; total: number; totalPages: number };
}> {
   const [resourceScope, performanceScope] = await Promise.all([getResourceScope(actor), getPerformanceScope(actor)]);
   const resourceAllowed = new Set(resourceScope);
   const performanceAllowed = new Set(performanceScope);
   scopeUserIds = scopeUserIds.filter((id) => resourceAllowed.has(id) && performanceAllowed.has(id));

   // Step 1: Get base user set from scope + Core filters
   const users = await prisma.user.findMany({
      where: {
         id: { in: scopeUserIds },
         isActive: true,
         ...(filters.departmentIds?.length ? { departmentId: { in: filters.departmentIds } } : {}),
         ...(filters.staffRoleIds?.length ? { roleId: { in: filters.staffRoleIds } } : {}),
         ...(filters.managerIds?.length ? { reportsToId: { in: filters.managerIds } } : {}),
      },
      include: { role: true, department: true },
   });

   // Step 2: Batch load data from actor-scoped public contracts
   const results: CrossModuleResult[] = [];
   const userIds = users.map((user) => user.id);
   const availabilityFrom = filters.availabilityFrom ?? new Date();
   const [resourceResult, performanceResult, skillResult, leadTeams] = await Promise.all([
      available(async () => ({
         start: await getAuthorizedResourceContexts(actor, userIds, availabilityFrom),
         end: filters.availabilityUntil ? await getAuthorizedResourceContexts(actor, userIds, filters.availabilityUntil) : null,
      }), "Resource data could not be loaded."),
      available(() => getAuthorizedPerformanceSummaries(actor, userIds), "Performance data could not be loaded."),
      available(() => getAuthorizedUserSkillsBatch(actor, userIds), "Skills could not be loaded."),
      filters.teamLeadIds?.length
         ? prisma.projectTeam.findMany({ where: { teamLeadUserId: { in: filters.teamLeadIds }, active: true }, select: { id: true } })
         : Promise.resolve([]),
   ]);
   const availability = {
      resource: resourceResult.status === "AVAILABLE" ? { status: "AVAILABLE" as const } : resourceResult,
      performance: performanceResult.status === "AVAILABLE" ? { status: "AVAILABLE" as const } : performanceResult,
      skills: skillResult.status === "AVAILABLE" ? { status: "AVAILABLE" as const } : skillResult,
   };
   const empty = () => ({
      status: "UNAVAILABLE" as const, availability, results: [], summary: null,
      departmentBreakdown: [], roleBreakdown: [], projectBreakdown: [],
      pagination: { page: 1, pageSize: Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 50))), total: 0, totalPages: 1 },
   });
   if (resourceResult.status === "UNAVAILABLE") return empty();
   if (performanceResult.status === "UNAVAILABLE" && (filters.performanceStatuses?.length || filters.minPerformanceScore != null || filters.maxPerformanceScore != null || filters.sortBy === "performanceScore" || filters.sortBy === "performanceTrend")) return empty();
   if (skillResult.status === "UNAVAILABLE" && (filters.skillIds?.length || filters.minSkillProficiency || filters.primarySkillOnly)) return empty();
   const resourceContexts = resourceResult.data.start;
   const endContexts = resourceResult.data.end;
   const performanceSummaries: Awaited<ReturnType<typeof getAuthorizedPerformanceSummaries>> = performanceResult.status === "AVAILABLE" ? performanceResult.data : new Map();
   const skillsByUser: Awaited<ReturnType<typeof getAuthorizedUserSkillsBatch>> = skillResult.status === "AVAILABLE" ? skillResult.data : new Map();
   const allowedTeamIds = new Set(leadTeams.map((team) => team.id));

   for (const user of users) {
      // Availability is a snapshot at availabilityFrom (or now) and, when an
      // end is provided, must remain true through availabilityUntil.
      const resourceCtx = resourceContexts.get(user.id);
      if (!resourceCtx) continue;
      const endCtx = endContexts ? endContexts.get(user.id) : resourceCtx;
      if (!endCtx) continue;

      // Apply Resource filters
      if (filters.allocationStates?.length && !filters.allocationStates.includes(resourceCtx.allocationStatus as UtilizationStatus)) continue;
      if (filters.minAllocation != null && resourceCtx.totalAllocation < filters.minAllocation) continue;
      if (filters.maxAllocation != null && resourceCtx.totalAllocation > filters.maxAllocation) continue;
      if (filters.minAvailableCapacity != null && resourceCtx.availableCapacity < filters.minAvailableCapacity) continue;
      if (filters.availableOnly && resourceCtx.availableCapacity <= 0) continue;
      if (filters.availabilityUntil && filters.minAvailableCapacity != null && endCtx.availableCapacity < filters.minAvailableCapacity) continue;
      if (filters.availabilityUntil && filters.availableOnly && endCtx.availableCapacity <= 0) continue;
      if (filters.benchOnly && !(resourceCtx.allocationStatus === "BENCH" && resourceCtx.requiresProject)) continue;
      if (filters.overallocatedOnly && resourceCtx.allocationStatus !== "OVERALLOCATED") continue;

      // Project filter
      if (filters.projectIds?.length) {
         if (!resourceCtx.currentAssignments.some((assignment) => filters.projectIds!.includes(assignment.projectId))) continue;
      }
      if (filters.projectTeamIds?.length && !resourceCtx.currentAssignments.some((assignment) => assignment.projectTeamId !== null && filters.projectTeamIds!.includes(assignment.projectTeamId))) continue;
      if (filters.teamLeadIds?.length) {
         if (!resourceCtx.currentAssignments.some((assignment) => assignment.projectTeamId !== null && allowedTeamIds.has(assignment.projectTeamId))) continue;
      }
      if (filters.upcomingReleaseFrom && !resourceCtx.upcomingReleases.some((release) => release.releaseDate >= filters.upcomingReleaseFrom! && (!filters.upcomingReleaseUntil || release.releaseDate <= filters.upcomingReleaseUntil))) continue;
      if (filters.upcomingReleaseUntil && !filters.upcomingReleaseFrom && !resourceCtx.upcomingReleases.some((release) => release.releaseDate <= filters.upcomingReleaseUntil!)) continue;

      // Load Performance data
      const perfSummary = performanceSummaries.get(user.id);

      // Apply Performance filters
      if (filters.performanceStatuses?.length) {
         const status = perfSummary?.warningStatus ?? "NO_DATA";
         if (!filters.performanceStatuses.includes(status as WarningStatus & NonNullable<CrossModuleFilter["performanceStatuses"]>[number])) continue;
      }
      if (filters.minPerformanceScore != null && (perfSummary?.currentScore === null || perfSummary?.currentScore === undefined || perfSummary.currentScore < filters.minPerformanceScore)) continue;
      if (filters.maxPerformanceScore != null && (perfSummary?.currentScore === null || perfSummary?.currentScore === undefined || perfSummary.currentScore > filters.maxPerformanceScore)) continue;

      // Load Skills
      const skills = skillsByUser.get(user.id) ?? [];

      // Apply Skill filters
      if (filters.skillIds?.length) {
         const matchingSkills = skills.filter((s) => filters.skillIds!.includes(s.skillId));
         const hasSkill = matchingSkills.length > 0;
         if (!hasSkill) continue;
         if (filters.minSkillProficiency) {
            const rank: Record<string, number> = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3, EXPERT: 4 };
            if (!matchingSkills.some((skill) => rank[skill.proficiencyLevel] >= rank[filters.minSkillProficiency!])) continue;
         }
      }
      if (filters.minSkillProficiency) {
         const proficiencyRank: Record<string, number> = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3, EXPERT: 4 };
         const minRank = proficiencyRank[filters.minSkillProficiency] || 0;
         const eligibleSkills = filters.skillIds?.length ? skills.filter((s) => filters.skillIds!.includes(s.skillId)) : skills;
         const hasMinSkill = eligibleSkills.some((s) => proficiencyRank[s.proficiencyLevel] >= minRank);
         if (!hasMinSkill) continue;
      }
      if (filters.primarySkillOnly) {
         const primarySkills = skills.filter((s) => s.isPrimary);
         if (filters.skillIds?.length) {
            const hasPrimary = primarySkills.some((s) => filters.skillIds!.includes(s.skillId));
            if (!hasPrimary) continue;
         }
      }

      // Build attention flags
      const attentionFlags: string[] = [];
      if (resourceCtx.allocationStatus === "OVERALLOCATED") attentionFlags.push("Overallocated");
      if (perfSummary?.warningStatus === "REVIEW_TRIGGERED") attentionFlags.push("Review Triggered");
      if (perfSummary?.warningStatus === "CAUTION") attentionFlags.push("Performance Caution");

      results.push({
         userId: user.id,
         fullName: user.fullName,
         roleName: user.role?.name ?? null,
         jobTitle: user.jobTitle,
         departmentName: user.department?.name ?? null,
         totalAllocation: resourceCtx.totalAllocation,
         availableCapacity: resourceCtx.availableCapacity,
         allocationStatus: resourceCtx.allocationStatus,
         requiresProject: resourceCtx.requiresProject,
         currentProjects: resourceCtx.currentAssignments.map((a) => ({ id: a.projectId, teamId: a.projectTeamId, name: a.projectName, allocation: a.allocationPercentage })),
         upcomingRelease: resourceCtx.upcomingReleases.length > 0
            ? { projectName: resourceCtx.upcomingReleases[0].projectName, date: resourceCtx.upcomingReleases[0].releaseDate }
            : null,
         skills: skills.map((s) => ({ name: s.skillName, proficiency: s.proficiencyLevel, isPrimary: s.isPrimary })),
         kpiScore: perfSummary?.currentScore ?? null,
         kpiTrend: perfSummary?.trend ?? null,
         kpiWarningStatus: perfSummary?.warningStatus ?? null,
         attentionFlags,
      });
   }

   // Step 3: Compute summary
   let totalKpi = 0;
   let kpiCount = 0;
   let onTrack = 0;
   let caution = 0;
   let reviewTriggered = 0;

   for (const r of results) {
      if (r.kpiScore !== null) { totalKpi += r.kpiScore; kpiCount++; }
      if (r.kpiWarningStatus === "ON_TRACK") onTrack++;
      else if (r.kpiWarningStatus === "CAUTION") caution++;
      else if (r.kpiWarningStatus === "REVIEW_TRIGGERED") reviewTriggered++;
   }

   const summary: AnalyticsSummary = {
      totalResources: users.length,
      matchingResources: results.length,
      avgAllocation: results.length > 0 ? Math.round(results.reduce((s, r) => s + r.totalAllocation, 0) / results.length) : 0,
      totalAvailableCapacity: results.filter((r) => r.requiresProject || r.totalAllocation > 0).reduce((s, r) => s + r.availableCapacity, 0),
      benchCount: results.filter((r) => r.allocationStatus === "BENCH" && r.requiresProject).length,
      overallocatedCount: results.filter((r) => r.allocationStatus === "OVERALLOCATED").length,
      avgKpi: kpiCount > 0 ? Math.round(totalKpi / kpiCount) : null,
      onTrackCount: performanceResult.status === "AVAILABLE" ? onTrack : null,
      cautionCount: performanceResult.status === "AVAILABLE" ? caution : null,
      reviewTriggeredCount: performanceResult.status === "AVAILABLE" ? reviewTriggered : null,
   };

   // Step 4: Compute breakdowns
   const deptMap = new Map<string, DepartmentAnalytics>();
   const roleMap = new Map<string, RoleAnalytics>();
   const projMap = new Map<number, ProjectAnalytics>();

   for (const r of results) {
      // Department
      const deptName = r.departmentName ?? "Unassigned";
      const dept = deptMap.get(deptName) ?? { departmentName: deptName, resources: 0, avgAllocation: 0, availableCapacity: 0, avgKpi: null, onTrack: 0, caution: 0, reviewTriggered: 0 };
      dept.resources++;
      dept.avgAllocation += r.totalAllocation;
      dept.availableCapacity += r.availableCapacity;
      if (r.kpiWarningStatus === "ON_TRACK") dept.onTrack++;
      else if (r.kpiWarningStatus === "CAUTION") dept.caution++;
      else if (r.kpiWarningStatus === "REVIEW_TRIGGERED") dept.reviewTriggered++;
      deptMap.set(deptName, dept);

      // Role
      const roleName = r.roleName ?? "Unassigned";
      const role = roleMap.get(roleName) ?? { roleName, resources: 0, avgAllocation: 0, availableCapacity: 0, avgKpi: null };
      role.resources++;
      role.avgAllocation += r.totalAllocation;
      role.availableCapacity += r.availableCapacity;
      roleMap.set(roleName, role);

      // Project
      for (const proj of r.currentProjects) {
         const pa = projMap.get(proj.id) ?? { projectName: proj.name, resources: 0, totalAllocation: 0, availableCapacity: 0, avgKpi: null, onTrack: 0, caution: 0, reviewTriggered: 0 };
         pa.resources++;
         pa.totalAllocation += proj.allocation;
         projMap.set(proj.id, pa);
      }
   }

   // Finalize averages
   const departmentBreakdown = [...deptMap.values()].map((d) => ({ ...d, avgAllocation: d.resources > 0 ? Math.round(d.avgAllocation / d.resources) : 0 }));
   const roleBreakdown = [...roleMap.values()].map((r) => ({ ...r, avgAllocation: r.resources > 0 ? Math.round(r.avgAllocation / r.resources) : 0 }));
   const projectBreakdown = [...projMap.values()];

   const direction = filters.sortDirection === "asc" ? 1 : -1;
   const sortValue = (result: CrossModuleResult): string | number => {
      switch (filters.sortBy) {
         case "allocation": return result.totalAllocation;
         case "availableCapacity": return result.availableCapacity;
         case "releaseDate": return result.upcomingRelease?.date.getTime() ?? Number.MAX_SAFE_INTEGER;
         case "performanceScore": return result.kpiScore ?? Number.NEGATIVE_INFINITY;
         case "performanceTrend": return result.kpiTrend ?? "";
         default: return result.fullName.toLocaleLowerCase();
      }
   };
   const sortedResults = [...results].sort((left, right) => {
      const a = sortValue(left); const b = sortValue(right);
      return typeof a === "number" && typeof b === "number" ? (a - b) * direction : String(a).localeCompare(String(b)) * direction;
   });
   const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 50)));
   const totalPages = Math.max(1, Math.ceil(sortedResults.length / pageSize));
   const page = Math.min(totalPages, Math.max(1, Math.floor(filters.page ?? 1)));
   const pageResults = sortedResults.slice((page - 1) * pageSize, page * pageSize);
   return { status: compositionStatus([resourceResult, performanceResult, skillResult]), availability, results: pageResults, summary, departmentBreakdown, roleBreakdown, projectBreakdown, pagination: { page, pageSize, total: sortedResults.length, totalPages } };
}

/**
 * Get all active user IDs (for org-wide scope).
 */
export async function getAllActiveUserIds(): Promise<number[]> {
   const users = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
   return users.map((u) => u.id);
}

/**
 * Get user IDs in a Team Lead's scope.
 */
export async function getTeamLeadScopeUserIds(teamLeadId: number): Promise<number[]> {
   const teams = await prisma.projectTeam.findMany({
      where: { teamLeadUserId: teamLeadId, active: true },
      select: { id: true },
   });
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: { projectTeamId: { in: teams.map((t) => t.id) }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED", "PLANNED"] } },
      select: { userId: true },
   });
   return [...new Set(assignments.map((a) => a.userId))];
}
