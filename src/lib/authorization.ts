import "server-only";

import type { UserWithRole } from "@/lib/auth";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { getAllDescendants } from "@/lib/hierarchy";
import { prisma } from "@/lib/prisma";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { visibleProjectResourceIds } from "@/lib/resourceVisibility";
import { getAccessibleProjectIds, userIdsAssignedToProjects } from "@/lib/projectScope";

async function allActiveUserIds(): Promise<number[]> {
  const rows = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
  return rows.map((row) => row.id);
}

/**
 * F1 ownership: people currently (or in future) assigned to work this user owns as the responsible Team Lead
 * (assignment snapshot, else the active project team they lead) or oversees as the project's Development Manager.
 */
async function getOwnedResourceIds(userId: number, now: Date = new Date()): Promise<number[]> {
  const rows = (await prisma.projectResourceAssignment.findMany({
    where: {
      status: { not: "CANCELLED" },
      OR: [
        { teamLeadUserId: userId },
        { teamLeadUserId: null, projectTeam: { teamLeadUserId: userId, active: true } },
        { project: { developmentManagerUserId: userId } },
      ],
    },
    select: { userId: true, status: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true },
  })) ?? [];
  return [...new Set(rows.filter((row) => isAssignmentEffective(row, now) || row.startDate.getTime() > now.getTime()).map((row) => row.userId))];
}

async function projectResourceIds(userId: number, projectIds?: number[]): Promise<number[]> {
  if (projectIds?.length === 0) return [userId];
  const projects = await prisma.project.findMany({
    where: projectIds ? { id: { in: projectIds } } : { OR: [
      { developmentManagerUserId: userId }, { projectManagerUserId: userId }, { deliveryManagerUserId: userId }, { hopUserId: userId },
      { teams: { some: { active: true, teamLeadUserId: userId } } },
      { assignments: { some: { userId, status: { in: ["ACTIVE", "PLANNED", "RELEASE_SCHEDULED"] } } } },
    ] },
    select: {
      id: true, status: true, expectedEndDate: true, developmentManagerUserId: true, projectManagerUserId: true, deliveryManagerUserId: true, hopUserId: true,
      teams: { where: { active: true }, select: { active: true, teamLeadUserId: true } },
      assignments: { select: { userId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true } },
    },
  });
  return visibleProjectResourceIds(projects ?? [], userId, new Date(), projectIds);
}

/**
 * Domain authorization is deliberately independent: plain hierarchy-based resource access never
 * grants KPI access. Project leadership (Team Lead/Development Manager) is the one exception —
 * see getPerformanceScope below.
 */
export async function getResourceScope(user: UserWithRole): Promise<number[]> {
  if (isSuperAdmin(user)) return allActiveUserIds();
  if (hasCapability(user, "canViewAllResources")) {
    const projectIds = await getAccessibleProjectIds(user, { hasOrgWideDefault: true, includePM: true });
    return projectIds === null ? allActiveUserIds() : projectResourceIds(user.id, projectIds);
  }
  if (hasCapability(user, "canViewResources")) {
    // Recorded department heads also oversee unassigned employees in their departments.
    // Keep this separate from organisation-wide access and from profile/edit permissions.
    const [projectIds, departmentPeople] = await Promise.all([
      projectResourceIds(user.id),
      prisma.user.findMany({
        where: { isActive: true, department: { active: true, hodId: user.id } },
        select: { id: true },
      }),
    ]);
    return [...new Set([...projectIds, ...(departmentPeople ?? []).map((person) => person.id)])];
  }
  return [user.id];
}

export async function getPerformanceScope(user: UserWithRole): Promise<number[]> {
  if (isSuperAdmin(user)) return allActiveUserIds();
  if (hasCapability(user, "canManagePerformance")) {
    const projectIds = await getAccessibleProjectIds(user, { hasOrgWideDefault: true });
    return projectIds === null ? allActiveUserIds() : userIdsAssignedToProjects(projectIds);
  }
  if (hasCapability(user, "canViewPerformanceDetail")) {
    // Project leadership grants KPI visibility for that project's people (a Team Lead/Development
    // Manager can see their team's scores), same ownership rule as the resource domain — but a
    // Project Manager does NOT get this (their assignment isn't included: getOwnedResourceIds is
    // DM/Team-Lead only, unlike getResourceScope's PM-inclusive project lookup above).
    const [descendants, owned] = await Promise.all([getAllDescendants(user.id), getOwnedResourceIds(user.id)]);
    return [...new Set([user.id, ...descendants.map((row) => row.id), ...owned])];
  }
  return [user.id];
}

export async function canViewResourceUser(user: UserWithRole, targetUserId: number): Promise<boolean> {
  return (await getResourceScope(user)).includes(targetUserId);
}

export async function canViewPerformanceUser(user: UserWithRole, targetUserId: number): Promise<boolean> {
  if (!hasCapability(user, "canViewPerformanceSummary") && !isSuperAdmin(user) && user.id !== targetUserId) return false;
  return (await getPerformanceScope(user)).includes(targetUserId);
}

