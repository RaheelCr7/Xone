import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
/**
 * Resource Public Service Contract
 * © 2026 Xpert Digital — XD Resource Portal public API for the Resource Management domain.
 */
/**
 * Resource Public Service Contract
 *
 * This is the authorized public interface for the Resource Management module.
 * Other modules (Performance, AI, Insights, HR) should use these
 * functions to access resource data. Do NOT query resource tables directly.
 *
 * Module: RESOURCE MANAGEMENT
 * Owner: Resource Management Domain
 * Consumers: Performance, AI, Insights, HR, Future Modules
 */

import "server-only";
import { latestReleaseBoundary, releaseDateForDisplay } from "./releaseDates";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { canViewResourceUser, getResourceScope } from "@/lib/authorization";
import { computeAutomaticTotalAllocation as computeTotalAllocation, deriveUtilizationStatus, computeAvailableCapacity, isAssignmentEffective, type UtilizationStatus } from "@/lib/resourceAllocationMath";
import { requiresProject } from "@/lib/projectRequirement";
import { getNoProjectNeededUserIds } from "@/lib/projectRequirementServer";
import { developmentManagerAt, type DevelopmentManagerPeriodRow } from "@/lib/resource/effectiveContextCore";

// ─── Public Types ───

export interface ResourceContext {
   userId: number;
   fullName: string;
   roleName: string | null;
   jobTitle: string | null;
   departmentName: string | null;
   totalAllocation: number;
   availableCapacity: number;
   /** First day free of all current and scheduled project commitments; null when unknown. */
   availableFrom?: Date | null;
   allocationStatus: UtilizationStatus;
   /** False for people outside the Project Delivery unit: 0% allocation is normal for them, not bench. */
   requiresProject: boolean;
   currentAssignments: ResourceAssignmentRef[];
   /** Scheduled to start after the context date (not yet counting toward allocation). */
   futureAssignments: ResourceAssignmentRef[];
   /** Derived: two or more effective assignments on the context date. */
   isShared: boolean;
   upcomingReleases: ResourceReleaseRef[];
}

export interface ResourceAssignmentRef {
   assignmentId: number;
   projectId: number;
   projectTeamId: number | null;
   projectName: string;
   projectCode: string;
   projectRole: string | null;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   releaseDate?: Date | null;
   status: string;
   /** Responsible Team Lead (historical snapshot; legacy rows fall back to the project team's lead). */
   teamLeadName: string | null;
   developmentManagerName: string | null;
}

export interface ResourceReleaseRef {
   assignmentId: number;
   projectName: string;
   allocationPercentage: number;
   releaseDate: Date;
   displayReleaseDate?: Date | null;
}

export interface ResourceHistoryEntry {
   assignmentId: number;
   projectName: string;
   projectCode: string;
   projectRole: string | null;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   endDate: Date | null;
   releaseDate?: Date | null;
   status: string;
   teamLeadName: string | null;
   developmentManagerName: string | null;
}

// ─── Leadership helpers ───

type AssignmentWithLeadership = {
   teamLead?: { fullName: string } | null;
   projectTeam?: { teamLead?: { fullName: string } | null } | null;
   projectId: number;
};

function teamLeadNameOf(assignment: AssignmentWithLeadership): string | null {
   return assignment.teamLead?.fullName ?? assignment.projectTeam?.teamLead?.fullName ?? null;
}

async function loadDevelopmentManagerPeriods(projectIds: number[]): Promise<DevelopmentManagerPeriodRow[]> {
   if (projectIds.length === 0) return [];
   const periods = (await prisma.projectDevelopmentManagerPeriod.findMany({
      where: { projectId: { in: [...new Set(projectIds)] } },
      include: { user: { select: { fullName: true } } },
   })) ?? [];
   return periods.map((period) => ({
      projectId: period.projectId, userId: period.userId, fullName: period.user.fullName,
      effectiveFrom: period.effectiveFrom, effectiveTo: period.effectiveTo,
   }));
}

function developmentManagerNameAt(
   assignment: { projectId: number; project?: { developmentManager?: { fullName: string } | null } | null },
   at: Date,
   periods: DevelopmentManagerPeriodRow[],
): string | null {
   const fallback = assignment.project?.developmentManager
      ? { userId: 0, fullName: assignment.project.developmentManager.fullName } : null;
   return developmentManagerAt(assignment.projectId, at, periods, fallback)?.fullName ?? null;
}

// ─── Public Functions ───

/**
 * Get a concise resource context for a user.
 * Used by: Performance screens, AI, Insights
 */
export async function getResourceContext(userId: number, effectiveDate: Date = new Date()): Promise<ResourceContext | null> {
   const user = await withAutomaticRelations(await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: { include: { unit: { select: { name: true } } } } },
   }), effectiveDate);
   if (!user) return null;

   const assignments = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId },
      include: {
         project: { select: { id: true, name: true, projectCode: true, expectedEndDate: true, developmentManager: { select: { fullName: true } } } },
         teamLead: { select: { fullName: true } },
         projectTeam: { select: { teamLead: { select: { fullName: true } } } },
      },
      orderBy: { startDate: "desc" },
   }), effectiveDate);
   const periods = await loadDevelopmentManagerPeriods(assignments.map((a) => a.projectId));

   const effective = assignments
      .map((a) => ({
         ...a,
         project: { ...a.project, id: a.projectId },
      }))
      .filter((a) =>
         isAssignmentEffective(
            {
               allocationPercentage: a.allocationPercentage,
               startDate: a.startDate,
               plannedReleaseDate: a.plannedReleaseDate,
               actualReleaseDate: a.actualReleaseDate,
               status: a.status,
            },
            effectiveDate,
         ),
      );

   const totalAllocation = computeTotalAllocation(
      effective.map((a) => ({
         allocationPercentage: a.allocationPercentage,
         startDate: a.startDate,
         plannedReleaseDate: a.plannedReleaseDate,
         actualReleaseDate: a.actualReleaseDate,
         status: a.status,
      })),
      effectiveDate,
   );

   const toRef = (a: (typeof assignments)[number], at: Date): ResourceAssignmentRef => ({
      assignmentId: a.id,
      projectId: a.projectId,
      projectTeamId: a.projectTeamId,
      projectName: a.project.name,
      projectCode: a.project.projectCode,
      projectRole: a.projectRole,
      allocationPercentage: a.allocationPercentage,
      startDate: a.startDate,
      plannedReleaseDate: a.plannedReleaseDate,
      releaseDate: releaseDateForDisplay(a.plannedReleaseDate, a.project.expectedEndDate),
      status: a.status,
      teamLeadName: teamLeadNameOf(a),
      developmentManagerName: developmentManagerNameAt(a, at, periods),
   });
   const currentAssignments: ResourceAssignmentRef[] = effective.map((a) => toRef(a, effectiveDate));
   const futureAssignments: ResourceAssignmentRef[] = assignments
      .filter((a) => a.status !== "CANCELLED" && !a.actualReleaseDate && a.startDate.getTime() > effectiveDate.getTime())
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
      .map((a) => toRef(a, a.startDate));

   const upcomingReleases: ResourceReleaseRef[] = effective
      .filter((a) => a.plannedReleaseDate && a.plannedReleaseDate > effectiveDate)
      .map((a) => ({
         assignmentId: a.id,
         projectName: a.project.name,
         allocationPercentage: a.allocationPercentage,
         releaseDate: a.plannedReleaseDate!,
         displayReleaseDate: releaseDateForDisplay(a.plannedReleaseDate, a.project.expectedEndDate),
      }));

   return {
      userId: user.id,
      fullName: user.fullName,
      roleName: user.role?.name ?? null,
      jobTitle: user.jobTitle,
      departmentName: user.department?.name ?? null,
      totalAllocation,
      availableCapacity: computeAvailableCapacity(totalAllocation),
      availableFrom: latestReleaseBoundary(assignments, effectiveDate),
      allocationStatus: deriveUtilizationStatus(totalAllocation),
      requiresProject: requiresProject(user.department?.name, user.department?.kind),
      currentAssignments,
      futureAssignments,
      isShared: new Set(currentAssignments.map(a => a.projectId)).size >= 2,
      upcomingReleases,
   };
}

export async function getAuthorizedResourceContext(actor: UserWithRole, userId: number, effectiveDate?: Date): Promise<ResourceContext | null> {
   if (!(await canViewResourceUser(actor, userId))) return null;
   return getResourceContext(userId, effectiveDate);
}

/**
 * Bounded batch context lookup. Authorization is intersected before either
 * user profiles or assignments are queried.
 */
export async function getAuthorizedResourceContexts(
   actor: UserWithRole,
   requestedUserIds: number[],
   effectiveDate: Date = new Date(),
): Promise<Map<number, ResourceContext>> {
   const uniqueIds = [...new Set(requestedUserIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   if (uniqueIds.length > 2_000) throw new Error("Resource context batch exceeds 2,000 users.");
   const allowed = new Set(await getResourceScope(actor));
   const userIds = uniqueIds.filter((id) => allowed.has(id));
   if (userIds.length === 0) return new Map();
   const [users, assignments] = await Promise.all([
      withAutomaticRelations(prisma.user.findMany({
         where: { id: { in: userIds }, isActive: true },
         select: { id: true, fullName: true, jobTitle: true, role: { select: { name: true } }, department: { select: { kind: true, name: true, unit: { select: { name: true } } } } },
      }), effectiveDate),
      withAutomaticRelations(prisma.projectResourceAssignment.findMany({
         where: { userId: { in: userIds } },
         include: {
            project: { select: { name: true, projectCode: true, expectedEndDate: true, developmentManager: { select: { fullName: true } } } },
            teamLead: { select: { fullName: true } },
            projectTeam: { select: { teamLead: { select: { fullName: true } } } },
         },
         orderBy: { startDate: "desc" },
      }), effectiveDate),
   ]);
   const periods = await loadDevelopmentManagerPeriods(assignments.map((a) => a.projectId));
   const assignmentsByUser = new Map<number, typeof assignments>();
   for (const assignment of assignments) {
      const group = assignmentsByUser.get(assignment.userId) ?? [];
      group.push(assignment);
      assignmentsByUser.set(assignment.userId, group);
   }
   const contexts = new Map<number, ResourceContext>();
   for (const user of users) {
      const effective = (assignmentsByUser.get(user.id) ?? []).filter((a) => isAssignmentEffective(a, effectiveDate));
      const totalAllocation = computeTotalAllocation(effective, effectiveDate);
      contexts.set(user.id, {
         userId: user.id,
         fullName: user.fullName,
         roleName: user.role?.name ?? null,
         jobTitle: user.jobTitle,
         departmentName: user.department?.name ?? null,
         totalAllocation,
         availableCapacity: computeAvailableCapacity(totalAllocation),
         availableFrom: latestReleaseBoundary(assignmentsByUser.get(user.id) ?? [], effectiveDate),
         allocationStatus: deriveUtilizationStatus(totalAllocation),
         requiresProject: requiresProject(user.department?.name, user.department?.kind),
         currentAssignments: effective.map((a) => ({
            assignmentId: a.id, projectId: a.projectId, projectTeamId: a.projectTeamId,
            projectName: a.project.name, projectCode: a.project.projectCode,
            projectRole: a.projectRole, allocationPercentage: a.allocationPercentage,
            startDate: a.startDate, plannedReleaseDate: a.plannedReleaseDate, releaseDate: releaseDateForDisplay(a.plannedReleaseDate, a.project.expectedEndDate), status: a.status,
            teamLeadName: teamLeadNameOf(a), developmentManagerName: developmentManagerNameAt(a, effectiveDate, periods),
         })),
         futureAssignments: [],
         isShared: new Set(effective.map(a => a.projectId)).size >= 2,
         upcomingReleases: effective.filter((a) => a.plannedReleaseDate && a.plannedReleaseDate > effectiveDate).map((a) => ({
            assignmentId: a.id, projectName: a.project.name,
            allocationPercentage: a.allocationPercentage, releaseDate: a.plannedReleaseDate!, displayReleaseDate: releaseDateForDisplay(a.plannedReleaseDate, a.project.expectedEndDate),
         })),
      });
   }
   return contexts;
}

/** Release-to-bench risks for an actor-scoped batch, evaluated at each user's next release. */
export async function getAuthorizedReleaseBenchRisks(
   actor: UserWithRole,
   requestedUserIds: number[],
   now: Date = new Date(),
): Promise<Map<number, ResourceReleaseRef>> {
   const uniqueIds = [...new Set(requestedUserIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   if (uniqueIds.length > 2_000) throw new Error("Release risk batch exceeds 2,000 users.");
   const allowed = new Set(await getResourceScope(actor));
   const userIds = uniqueIds.filter((id) => allowed.has(id));
   if (userIds.length === 0) return new Map();
   const assignments = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId: { in: userIds }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED", "PLANNED"] } },
      include: { project: { select: { name: true, expectedEndDate: true } } },
   }));
   const byUser = new Map<number, typeof assignments>();
   for (const assignment of assignments) {
      const group = byUser.get(assignment.userId) ?? [];
      group.push(assignment);
      byUser.set(assignment.userId, group);
   }
   const risks = new Map<number, ResourceReleaseRef>();
   // Becoming unallocated is only a risk for people who are expected to be on a project.
   const noProjectNeeded = await getNoProjectNeededUserIds(userIds);
   for (const [userId, rows] of byUser) {
      if (noProjectNeeded.has(userId)) continue;
      const finalRelease = latestReleaseBoundary(rows, now);
      if (!finalRelease || computeTotalAllocation(rows, finalRelease) !== 0) continue;
      const nextRelease = rows.find(row => row.plannedReleaseDate?.getTime() === finalRelease.getTime() || row.actualReleaseDate?.getTime() === finalRelease.getTime());
      if (!nextRelease) continue;
      risks.set(userId, {
         assignmentId: nextRelease.id,
         projectName: nextRelease.project.name,
         allocationPercentage: nextRelease.allocationPercentage,
         releaseDate: finalRelease,
         displayReleaseDate: releaseDateForDisplay(finalRelease, nextRelease.project.expectedEndDate),
      });
   }
   return risks;
}

/**
 * Get resource availability for a user on a specific date.
 * Used by: AI, Insights, candidate matching
 */
export async function getResourceAvailability(userId: number, date: Date = new Date()): Promise<{
   totalAllocation: number;
   availableCapacity: number;
   status: UtilizationStatus;
   requiresProject: boolean;
} | null> {
   const context = await getResourceContext(userId, date);
   if (!context) return null;
   return {
      totalAllocation: context.totalAllocation,
      availableCapacity: context.availableCapacity,
      status: context.allocationStatus,
      requiresProject: context.requiresProject,
   };
}

/**
 * Get current assignments for a user.
 * Used by: AI, Insights, Performance
 */
export async function getResourceAssignments(userId: number): Promise<ResourceAssignmentRef[]> {
   const context = await getResourceContext(userId);
   return context?.currentAssignments ?? [];
}

/**
 * Get upcoming resource releases for a scope of users.
 * Used by: AI, Insights, Management dashboards
 */
export async function getUpcomingResourceReleases(scopeUserIds: number[], daysAhead: number = 30): Promise<{
   userId: number;
   fullName: string;
   releases: ResourceReleaseRef[];
}[]> {
   const cutoff = new Date();
   cutoff.setDate(cutoff.getDate() + daysAhead);

   const results: { userId: number; fullName: string; releases: ResourceReleaseRef[] }[] = [];

   for (const userId of scopeUserIds) {
      const context = await getResourceContext(userId);
      if (!context || context.upcomingReleases.length === 0) continue;

      const upcoming = context.upcomingReleases.filter((r) => r.releaseDate <= cutoff);
      if (upcoming.length > 0) {
         results.push({ userId: context.userId, fullName: context.fullName, releases: upcoming });
      }
   }

   return results;
}

/**
 * Get resource capacity summary for a scope.
 * Used by: AI, Insights, Management dashboards
 */
export async function getResourceCapacitySummary(scopeUserIds: number[]): Promise<{
   totalResources: number;
   totalCapacity: number;
   totalAllocated: number;
   totalAvailable: number;
   benchCount: number;
   overallocatedCount: number;
}> {
   let totalAllocated = 0;
   let totalAvailable = 0;
   let benchCount = 0;
   let overallocatedCount = 0;

   for (const userId of scopeUserIds) {
      const availability = await getResourceAvailability(userId);
      if (!availability) continue;
      totalAllocated += availability.totalAllocation;
      totalAvailable += availability.availableCapacity;
      if (availability.status === "BENCH" && availability.requiresProject) benchCount++;
      if (availability.status === "OVERALLOCATED") overallocatedCount++;
   }

   return {
      totalResources: scopeUserIds.length,
      totalCapacity: scopeUserIds.length * 100,
      totalAllocated,
      totalAvailable,
      benchCount,
      overallocatedCount,
   };
}

/**
 * Get resource assignment history for a user (including released).
 * Used by: AI, HR, Resource 360
 */
export async function getResourceHistory(userId: number): Promise<ResourceHistoryEntry[]> {
   const assignments = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId },
      include: {
         project: { select: { name: true, projectCode: true, expectedEndDate: true, developmentManager: { select: { fullName: true } } } },
         teamLead: { select: { fullName: true } },
         projectTeam: { select: { teamLead: { select: { fullName: true } } } },
      },
      orderBy: { startDate: "desc" },
   }));
   const periods = await loadDevelopmentManagerPeriods(assignments.map((a) => a.projectId));

   return assignments.map((a) => ({
      assignmentId: a.id,
      projectName: a.project.name,
      projectCode: a.project.projectCode,
      projectRole: a.projectRole,
      allocationPercentage: a.allocationPercentage,
      startDate: a.startDate,
      plannedReleaseDate: a.plannedReleaseDate,
      endDate: a.actualReleaseDate,
      releaseDate: releaseDateForDisplay(a.plannedReleaseDate, a.project.expectedEndDate),
      status: a.status,
      // Team Lead is the historical snapshot; the Development Manager is the one in office when the assignment started.
      teamLeadName: teamLeadNameOf(a),
      developmentManagerName: developmentManagerNameAt(a, a.startDate, periods),
   }));
}

export async function getAuthorizedResourceHistory(actor: UserWithRole, userId: number): Promise<ResourceHistoryEntry[]> {
   if (!(await canViewResourceUser(actor, userId))) return [];
   return getResourceHistory(userId);
}

// F1 → F2 contract (effective assignments, responsible Team Lead, Development Manager, Bench/Shared).
import { resolveEffectiveResourceContext, resolveEffectiveResourceContexts } from "@/lib/resource/effectiveContext";
export { resolveEffectiveResourceContext, resolveEffectiveResourceContexts };

// ─── Allocation facts for admin screens (kept here so pages never touch the assignment table) ───

/** Allocation currently in effect for one person: live assignments and their total percentage. */
export async function getLiveAllocation(userId: number, now: Date = new Date()): Promise<{ projects: number; percent: number }> {
   const rows = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId, status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] }, startDate: { lte: now } },
      select: { id: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true },
   }));
   const active = rows.filter(row => isAssignmentEffective(row, now));
   return { projects: new Set(active.map(row => row.projectId)).size, percent: active.length ? 100 : 0 };
}

/** Per-person counts for the people list: open assignments (any planned or live status) and live allocation %. */
export async function getAllocationByUser(currentStatuses: readonly ("PLANNED" | "ACTIVE" | "RELEASE_SCHEDULED")[], now: Date = new Date()): Promise<{ projectCountByUser: Map<number, number>; allocationByUser: Map<number, number> }> {
   const rows = await withAutomaticRelations(prisma.projectResourceAssignment.findMany({ where: { status: { in: [...currentStatuses] } } }), now);
   const projectSets = new Map<number, Set<number>>();
   const allocationByUser = new Map<number, number>();
   for (const row of rows) {
      const projects = projectSets.get(row.userId) ?? new Set<number>();
      projects.add(row.projectId); projectSets.set(row.userId, projects);
      if (isAssignmentEffective(row, now)) allocationByUser.set(row.userId, 100);
   }
   return { projectCountByUser: new Map([...projectSets].map(([id, projects]) => [id, projects.size])), allocationByUser };
}

/** Names of the projects each person is or was on (not cancelled), for reports. */
export async function getProjectNamesByUser(userIds: number[]): Promise<Map<number, Set<string>>> {
   const names = new Map<number, Set<string>>();
   if (userIds.length === 0) return names;
   const rows = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({ where: { userId: { in: userIds }, status: { not: "CANCELLED" } }, select: { userId: true, project: { select: { name: true } } } }));
   for (const row of rows) names.set(row.userId, (names.get(row.userId) ?? new Set()).add(row.project.name));
   return names;
}
