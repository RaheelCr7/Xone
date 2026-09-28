import "server-only";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/auth";
import { resolveProjectScope } from "@/lib/projectScopeCore";

/** UserProjectScope rows for this person; null means no override rows exist (unrestricted). */
export async function getUserProjectScopeOverride(userId: number): Promise<number[] | null> {
  const rows = await prisma.userProjectScope.findMany({ where: { userId }, select: { projectId: true } });
  return rows.length > 0 ? rows.map((row) => row.projectId) : null;
}

/**
 * Projects this person leads (Development Manager or Team Lead, plus Project Manager when
 * `includePM` — resource-domain callers only, never the KPI/performance-domain ones) or has an
 * active assignment on.
 */
export async function getLedOrAssignedProjectIds(userId: number, options: { includePM?: boolean } = {}): Promise<number[]> {
  const leadershipOr: object[] = [{ developmentManagerUserId: userId }, { teams: { some: { teamLeadUserId: userId, active: true } } }];
  if (options.includePM) leadershipOr.push({ projectManagerUserId: userId });

  const [led, assigned] = await Promise.all([
    prisma.project.findMany({ where: { OR: leadershipOr }, select: { id: true } }),
    prisma.projectResourceAssignment.findMany({ where: { userId, status: { not: "CANCELLED" } }, select: { projectId: true } }),
  ]);
  return [...new Set([...led.map((p) => p.id), ...assigned.map((a) => a.projectId)])];
}

/** null = unrestricted (see every project); number[] = restricted to exactly these (may be empty). */
export async function getAccessibleProjectIds(user: UserWithRole, options: { hasOrgWideDefault: boolean; includePM?: boolean }): Promise<number[] | null> {
  if (isSuperAdmin(user)) return null;
  const [override, ledOrAssigned] = await Promise.all([
    options.hasOrgWideDefault ? getUserProjectScopeOverride(user.id) : Promise.resolve(null),
    options.hasOrgWideDefault ? Promise.resolve([]) : getLedOrAssignedProjectIds(user.id, { includePM: options.includePM }),
  ]);
  return resolveProjectScope({ isSuperAdmin: false, hasOrgWideDefault: options.hasOrgWideDefault, overrideProjectIds: override, ledOrAssignedProjectIds: ledOrAssigned });
}

/** Active-assignment people on any of these projects (never empty-array-means-everyone: an empty `projectIds` yields no rows). */
export async function userIdsAssignedToProjects(projectIds: number[]): Promise<number[]> {
  if (projectIds.length === 0) return [];
  const rows = await prisma.projectResourceAssignment.findMany({
    where: { projectId: { in: projectIds }, status: { not: "CANCELLED" } },
    select: { userId: true },
    distinct: ["userId"],
  });
  return rows.map((row) => row.userId);
}
