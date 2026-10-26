import { userRef } from "@/lib/selects";
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Management 360 Composition Service
 *
 * Composes organization-level data from Resource, Performance, Skill, and Project
 * public contracts into a unified management cockpit.
 *
 * ARCHITECTURE: This is a COMPOSITION layer. It does NOT own business logic.
 */

import { getNoProjectNeededUserIds } from "@/lib/projectRequirementServer";
import "server-only";
import { prisma } from "@/lib/prisma";
import { getAuthorizedPerformanceSummaries } from "@/lib/performance/public";
import { getForecastUsers } from "@/lib/resourceForecastServer";
import { getDemandStats } from "@/lib/resourceRequests";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { available, compositionStatus } from "@/lib/insights/availability";

export interface Management360Summary {
   workforce: {
      totalResources: number;
      fullyAllocated: number | null;
      partiallyAvailable: number | null;
      bench: number | null;
      overallocated: number | null;
      upcomingReleases: number | null;
   };
   performance: {
      orgKpiAverage: number | null;
      onTrack: number | null;
      caution: number | null;
      reviewTriggered: number | null;
      missingReviews: number | null;
   };
   demand: {
      openRequests: number | null;
      criticalRequests: number | null;
      unmetDemand: number | null;
   };
}

export interface DepartmentBreakdown {
   departmentName: string;
   resources: number;
   totalAllocation: number;
   availableCapacity: number;
   bench: number;
   overallocated: number;
   avgKpi: number | null;
}

export interface RoleBreakdown {
   roleName: string;
   resources: number;
   totalAllocation: number;
   availableCapacity: number;
   openDemand: number;
   avgKpi: number | null;
}

export interface TeamLeadComparison {
   teamLeadId: number;
   teamLeadName: string;
   resources: number;
   totalAllocation: number;
   openDemand: number;
   avgKpi: number | null;
   reviewTriggered: number;
   pendingReviews: number;
}

export interface Management360Result {
   status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
   availability: Record<"resource" | "performance" | "demand" | "team", { status: "AVAILABLE" } | { status: "UNAVAILABLE"; reason: string }>;
   summary: Management360Summary;
   attentionItems: any[];
   departmentBreakdown: DepartmentBreakdown[];
   roleBreakdown: RoleBreakdown[];
   teamLeadComparison: TeamLeadComparison[];
}

/**
 * Get Management 360 organization summary.
 */
export async function getManagement360(actor: UserWithRole): Promise<Management360Result> {
   if (!hasCapability(actor, "canManagePerformance") || !(hasCapability(actor, "canViewForecast") || hasCapability(actor, "canViewCapacity"))) {
      throw new Error("Management 360 access denied.");
   }
   const users = await prisma.user.findMany({
      where: { isActive: true },
      include: { role: true, department: true },
   });

   const userIds = users.map((u) => u.id);
   // People outside the Project Delivery unit aren't expected to be on a project, so idle ones aren't bench or spare capacity.
   const noProjectNeeded = await getNoProjectNeededUserIds(userIds);

   // Load data from public contracts concurrently
   const [resourceResult, performanceResult, demandResult] = await Promise.all([
      available(() => getForecastUsers(), "Resource data could not be loaded."),
      available(() => getAuthorizedPerformanceSummaries(actor, userIds), "Performance data could not be loaded."),
      available(async () => {
         const [stats, openRequests] = await Promise.all([
            getDemandStats(),
            prisma.resourceRequest.findMany({
               where: { status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] } },
               select: { requiredStaffRoleId: true },
            }),
         ]);
         return { stats, openRequests };
      }, "Demand data could not be loaded."),
   ]);
   const forecastUsers = resourceResult.status === "AVAILABLE" ? resourceResult.data : [];
   const performanceData = performanceResult.status === "AVAILABLE" ? [...performanceResult.data.values()] : [];
   const performanceByUser = new Map(performanceData.map((entry) => [entry.userId, entry]));
   const demandStats = demandResult.status === "AVAILABLE" ? demandResult.data.stats : null;

   const allocationByUser = new Map<number, number>();
   for (const forecastUser of forecastUsers) {
      allocationByUser.set(forecastUser.userId, forecastUser.assignments
         .filter((assignment) => isAssignmentEffective(assignment, new Date()))
         .reduce((sum, assignment) => sum + assignment.allocationPercentage, 0));
   }

   const workforce = { totalResources: 0, fullyAllocated: 0, partiallyAvailable: 0, bench: 0, overallocated: 0 };
   for (const user of users) {
      const allocation = allocationByUser.get(user.id) ?? 0;
      if (allocation === 0 && noProjectNeeded.has(user.id)) continue;
      workforce.totalResources++;
      if (allocation === 0) workforce.bench++;
      else if (allocation < 100) workforce.partiallyAvailable++;
      else if (allocation === 100) workforce.fullyAllocated++;
      else workforce.overallocated++;
   }

   // Performance aggregation
   let totalKpi = 0;
   let kpiCount = 0;
   let onTrack = 0;
   let caution = 0;
   let reviewTriggered = 0;

   for (const perf of performanceData) {
      if (perf.currentScore !== null) {
         totalKpi += perf.currentScore;
         kpiCount++;
      }
      const warning = perf.warningStatus;
      if (warning === "ON_TRACK") onTrack++;
      else if (warning === "CAUTION") caution++;
      else if (warning === "REVIEW_TRIGGERED") reviewTriggered++;
   }

   // Department breakdown
   const deptMap = new Map<string, DepartmentBreakdown>();
   for (const user of users) {
      const deptName = user.department?.name ?? "Unassigned";
      const dept = deptMap.get(deptName) ?? { departmentName: deptName, resources: 0, totalAllocation: 0, availableCapacity: 0, bench: 0, overallocated: 0, avgKpi: null };
      dept.resources++;
      const allocation = allocationByUser.get(user.id) ?? 0;
      const idleByDesign = allocation === 0 && noProjectNeeded.has(user.id);
      dept.totalAllocation += allocation;
      if (!idleByDesign) dept.availableCapacity += Math.max(0, 100 - allocation);
      if (allocation === 0 && !idleByDesign) dept.bench++;
      if (allocation > 100) dept.overallocated++;
      const score = performanceByUser.get(user.id)?.currentScore;
      if (score !== null && score !== undefined) dept.avgKpi = (dept.avgKpi ?? 0) + score;
      deptMap.set(deptName, dept);
   }

   // Role breakdown
   const roleMap = new Map<string, RoleBreakdown>();
   for (const user of users) {
      const roleName = user.role?.name ?? "Unassigned";
      const role = roleMap.get(roleName) ?? { roleName, resources: 0, totalAllocation: 0, availableCapacity: 0, openDemand: 0, avgKpi: null };
      role.resources++;
      const allocation = allocationByUser.get(user.id) ?? 0;
      role.totalAllocation += allocation;
      if (!(allocation === 0 && noProjectNeeded.has(user.id))) role.availableCapacity += Math.max(0, 100 - allocation);
      roleMap.set(roleName, role);
   }

   const scoreByDepartment = new Map<string, { total: number; count: number }>();
   for (const user of users) {
      const score = performanceByUser.get(user.id)?.currentScore;
      if (score === null || score === undefined) continue;
      const name = user.department?.name ?? "Unassigned";
      const value = scoreByDepartment.get(name) ?? { total: 0, count: 0 };
      value.total += score;
      value.count++;
      scoreByDepartment.set(name, value);
   }
   for (const dept of deptMap.values()) {
      const scored = scoreByDepartment.get(dept.departmentName);
      dept.avgKpi = scored ? Math.round(scored.total / scored.count) : null;
   }
   const scoreByRole = new Map<string, { total: number; count: number }>();
   for (const user of users) {
      const score = performanceByUser.get(user.id)?.currentScore;
      if (score === null || score === undefined) continue;
      const name = user.role?.name ?? "Unassigned";
      const value = scoreByRole.get(name) ?? { total: 0, count: 0 };
      value.total += score;
      value.count++;
      scoreByRole.set(name, value);
   }
   for (const role of roleMap.values()) {
      const scored = scoreByRole.get(role.roleName);
      role.avgKpi = scored ? Math.round(scored.total / scored.count) : null;
   }

   const openRequests = demandResult.status === "AVAILABLE" ? demandResult.data.openRequests : [];
   const roleNameById = new Map(users.filter((user) => user.role).map((user) => [user.roleId, user.role!.name]));
   for (const request of openRequests) {
      if (!request.requiredStaffRoleId) continue;
      const roleName = roleNameById.get(request.requiredStaffRoleId) ?? "Unassigned";
      const role = roleMap.get(roleName);
      if (role) role.openDemand++;
   }

   // Team Lead comparison
   const teamResult = await available(async () => {
   const tlAssignments = await prisma.projectTeam.findMany({
      where: { active: true, teamLeadUserId: { not: null } },
      include: { teamLead: { select: userRef } },
   });
   const teamIds = tlAssignments.map((team) => team.id);
   const leadIds = [...new Set(tlAssignments.map((team) => team.teamLeadUserId!).filter(Boolean))];
   const [teamAssignments, pendingReviews] = await Promise.all([
      prisma.projectResourceAssignment.findMany({ where: { projectTeamId: { in: teamIds } }, select: { projectTeamId: true, userId: true } }),
      performanceResult.status === "AVAILABLE" ? prisma.weeklyScore.findMany({ where: { currentApproverId: { in: leadIds }, status: "PENDING" }, select: { currentApproverId: true } }) : Promise.resolve([]),
   ]);
   const membersByTeam = new Map<number, Set<number>>();
   for (const assignment of teamAssignments) {
      if (assignment.projectTeamId === null) continue;
      const members = membersByTeam.get(assignment.projectTeamId) ?? new Set<number>();
      members.add(assignment.userId);
      membersByTeam.set(assignment.projectTeamId, members);
   }
   const pendingByLead = new Map<number, number>();
   for (const review of pendingReviews) {
      if (review.currentApproverId === null) continue;
      pendingByLead.set(review.currentApproverId, (pendingByLead.get(review.currentApproverId) ?? 0) + 1);
   }
   const tlComparison: TeamLeadComparison[] = [];
   for (const team of tlAssignments) {
      const memberIds = [...(membersByTeam.get(team.id) ?? [])];
      const memberScores = memberIds.map((id) => performanceByUser.get(id)).filter((entry) => entry !== undefined);
      tlComparison.push({
         teamLeadId: team.teamLeadUserId!,
         teamLeadName: team.teamLead?.fullName ?? "Unknown",
         resources: memberIds.length,
         totalAllocation: memberIds.reduce((sum, id) => sum + (allocationByUser.get(id) ?? 0), 0),
         openDemand: 0,
         avgKpi: memberScores.some((entry) => entry.currentScore !== null) ? Math.round(memberScores.reduce((sum, entry) => sum + (entry.currentScore ?? 0), 0) / memberScores.filter((entry) => entry.currentScore !== null).length) : null,
         reviewTriggered: memberScores.filter((entry) => entry.warningStatus === "REVIEW_TRIGGERED").length,
         pendingReviews: pendingByLead.get(team.teamLeadUserId!) ?? 0,
      });
   }

   return [...new Map(tlComparison.map((tl) => [tl.teamLeadId, tl])).values()];
   }, "Team comparison could not be loaded.");

   // Attention items
   const attentionItems: any[] = [];
   if (resourceResult.status === "AVAILABLE" && workforce.overallocated > 0) {
      attentionItems.push({ severity: "WARNING", category: "RESOURCE", message: `${workforce.overallocated} resources are overallocated` });
   }
   if (performanceResult.status === "AVAILABLE" && reviewTriggered > 0) {
      attentionItems.push({ severity: "CRITICAL", category: "PERFORMANCE", message: `${reviewTriggered} resources in Review Triggered status` });
   }
   if (demandStats && demandStats.criticalRequests > 0) {
      attentionItems.push({ severity: "CRITICAL", category: "DEMAND", message: `${demandStats.criticalRequests} critical resource requests open` });
   }
   if (demandStats && demandStats.unmetDemand > 0) {
      attentionItems.push({ severity: "WARNING", category: "DEMAND", message: `${demandStats.unmetDemand} unmet resource demand` });
   }

   return {
      status: compositionStatus([resourceResult, performanceResult, demandResult, teamResult]),
      availability: {
         resource: resourceResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : resourceResult,
         performance: performanceResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : performanceResult,
         demand: demandResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : demandResult,
         team: teamResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : teamResult,
      },
      summary: {
         workforce: {
            totalResources: workforce.totalResources,
            fullyAllocated: resourceResult.status === "AVAILABLE" ? workforce.fullyAllocated : null,
            partiallyAvailable: resourceResult.status === "AVAILABLE" ? workforce.partiallyAvailable : null,
            bench: resourceResult.status === "AVAILABLE" ? workforce.bench : null,
            overallocated: resourceResult.status === "AVAILABLE" ? workforce.overallocated : null,
            upcomingReleases: resourceResult.status === "AVAILABLE" ? forecastUsers.reduce((sum, entry) => sum + entry.assignments.filter((assignment) => assignment.status === "RELEASE_SCHEDULED" && assignment.plannedReleaseDate && assignment.plannedReleaseDate > new Date() && assignment.plannedReleaseDate <= new Date(Date.now() + 30 * 86400000)).length, 0) : null,
         },
         performance: {
            orgKpiAverage: performanceResult.status === "AVAILABLE" && kpiCount > 0 ? Math.round(totalKpi / kpiCount) : null,
            onTrack: performanceResult.status === "AVAILABLE" ? onTrack : null,
            caution: performanceResult.status === "AVAILABLE" ? caution : null,
            reviewTriggered: performanceResult.status === "AVAILABLE" ? reviewTriggered : null,
            missingReviews: performanceResult.status === "AVAILABLE" ? users.length - performanceData.filter((entry) => entry.currentScore !== null).length : null,
         },
         demand: {
            openRequests: demandStats?.openRequests ?? null,
            criticalRequests: demandStats?.criticalRequests ?? null,
            unmetDemand: demandStats?.unmetDemand ?? null,
         },
      },
      attentionItems,
      departmentBreakdown: [...deptMap.values()],
      roleBreakdown: [...roleMap.values()],
      teamLeadComparison: teamResult.status === "AVAILABLE" && resourceResult.status === "AVAILABLE" ? teamResult.data : [],
   };
}
