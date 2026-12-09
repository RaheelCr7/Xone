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
    prisma.projectResourceAssignment.findMany({ where: { userId, isLeadershipBooking: false, status: { not: "CANCELLED" } }, select: { projectId: true } }),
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

export interface UserProjectRelation {
  projectId: number;
  projectName: string;
  projectCode: string;
  relation: "RESOURCE" | "TEAM_LEAD" | "DEVELOPMENT_MANAGER" | "PROJECT_MANAGER";
  allocationPercentage: number | null;
  startDate: Date | null;
  plannedReleaseDate: Date | null;
  actualReleaseDate: Date | null;
  status: string | null;
  /** True for a resource assignment that has ended (released). Leadership rows are never "ended". */
  ended: boolean;
}

/**
 * Every way this person relates to a project — for the admin Employee Management detail page.
 * Deliberately does NOT go through getResourceScope/canViewResourceUser: an admin managing a
 * person's account needs to see this regardless of whether they personally hold a resource-
 * viewing capability. Gate the *page*, not this query.
 */
export async function getUserProjectRelations(userId: number): Promise<UserProjectRelation[]> {
  const [led, assignments] = await Promise.all([
    prisma.project.findMany({
      where: { OR: [{ developmentManagerUserId: userId }, { projectManagerUserId: userId }, { teams: { some: { teamLeadUserId: userId, active: true } } }] },
      select: { id: true, name: true, projectCode: true, developmentManagerUserId: true, projectManagerUserId: true },
    }),
    prisma.projectResourceAssignment.findMany({
      where: { userId, status: { not: "CANCELLED" } },
      select: {
        allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true,
        project: { select: { id: true, name: true, projectCode: true } },
      },
      orderBy: { startDate: "desc" },
    }),
  ]);

  const rows: UserProjectRelation[] = [];
  for (const project of led) {
    if (project.developmentManagerUserId === userId) rows.push({ projectId: project.id, projectName: project.name, projectCode: project.projectCode, relation: "DEVELOPMENT_MANAGER", allocationPercentage: null, startDate: null, plannedReleaseDate: null, actualReleaseDate: null, status: null, ended: false });
    if (project.projectManagerUserId === userId) rows.push({ projectId: project.id, projectName: project.name, projectCode: project.projectCode, relation: "PROJECT_MANAGER", allocationPercentage: null, startDate: null, plannedReleaseDate: null, actualReleaseDate: null, status: null, ended: false });
  }
  const ledTeamProjectIds = new Set(led.filter((p) => p.developmentManagerUserId !== userId && p.projectManagerUserId !== userId).map((p) => p.id));
  for (const project of led) {
    if (ledTeamProjectIds.has(project.id)) rows.push({ projectId: project.id, projectName: project.name, projectCode: project.projectCode, relation: "TEAM_LEAD", allocationPercentage: null, startDate: null, plannedReleaseDate: null, actualReleaseDate: null, status: null, ended: false });
  }
  for (const a of assignments) {
    rows.push({ projectId: a.project.id, projectName: a.project.name, projectCode: a.project.projectCode, relation: "RESOURCE", allocationPercentage: a.allocationPercentage, startDate: a.startDate, plannedReleaseDate: a.plannedReleaseDate, actualReleaseDate: a.actualReleaseDate, status: a.status, ended: a.status === "RELEASED" || (a.actualReleaseDate !== null && a.actualReleaseDate.getTime() <= Date.now()) });
  }
  return rows.sort((a, b) => Number(a.ended) - Number(b.ended) || a.projectName.localeCompare(b.projectName));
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
