import "server-only";

import type { UserWithRole } from "@/lib/auth";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { getAllDescendants } from "@/lib/hierarchy";
import { prisma } from "@/lib/prisma";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";

/**
 * F1 ownership: people currently (or in future) assigned to work this user owns as the responsible Team Lead
 * (assignment snapshot, else the active project team they lead) or oversees as the project's Development Manager.
 */
export async function getOwnedResourceIds(userId: number, now: Date = new Date()): Promise<number[]> {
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

/** Domain authorization is deliberately independent: resource access never grants KPI access. */
export async function getResourceScope(user: UserWithRole): Promise<number[]> {
  if (isSuperAdmin(user) || hasCapability(user, "canViewAllResources")) {
    const rows = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
    return rows.map((row) => row.id);
  }
  if (hasCapability(user, "canViewResources")) {
    const [descendants, owned] = await Promise.all([getAllDescendants(user.id), getOwnedResourceIds(user.id)]);
    return [...new Set([user.id, ...descendants.map((row) => row.id), ...owned])];
  }
  return [user.id];
}

export async function getPerformanceScope(user: UserWithRole): Promise<number[]> {
  if (isSuperAdmin(user) || hasCapability(user, "canManagePerformance")) {
    const rows = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
    return rows.map((row) => row.id);
  }
  if (hasCapability(user, "canViewPerformanceDetail")) {
    const descendants = await getAllDescendants(user.id);
    return [user.id, ...descendants.map((row) => row.id)];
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

