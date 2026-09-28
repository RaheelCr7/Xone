import "server-only";
import { prisma } from "@/lib/prisma";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import {
  resolveAuthorityChain,
  chainToHierarchy,
  isReportingAuthorityError,
  reportingReadinessFromOutcome,
  type AuthorityCandidate,
  type ReportingAuthorityOutcome,
  type HierarchyRung,
  type ReportingReadinessState,
} from "@/lib/reporting/authorityCore";

export type { ReportingAuthorityOutcome, ReportingAuthorityResult, ReportingAuthorityError, AuthorityType, AuthorityLevel, ReportingReadinessState } from "@/lib/reporting/authorityCore";
export { isReportingAuthorityError } from "@/lib/reporting/authorityCore";

function activePersonOccupant(person: { isActive: boolean; isSuspended: boolean } | null | undefined, userId: number | null): boolean {
  return userId !== null && !!person && person.isActive && !person.isSuspended;
}

const hodCandidate = (department: { id: number; hodId: number | null; hod: { isActive: boolean; isSuspended: boolean } | null } | null): AuthorityCandidate => ({
  level: "DEPARTMENT_HOD",
  type: "FUNCTIONAL",
  userId: department?.hodId ?? null,
  isActive: activePersonOccupant(department?.hod, department?.hodId ?? null),
  ...(department ? { departmentId: department.id } : {}),
});

/** The Team Lead responsible for `userId`'s effective assignment to `projectId` (F1 snapshot,
 * falling back to the assignment's ProjectTeam lead when the snapshot is null) -- reuses the
 * exact precedence already used by getOwnedResourceIds (src/lib/authorization.ts), never
 * reinvented. Returns a candidate with userId null if there's no effective assignment at all. */
async function responsibleTeamLeadCandidate(userId: number, projectId: number, effectiveDate: Date): Promise<AuthorityCandidate> {
  const assignments = await prisma.projectResourceAssignment.findMany({
    where: { userId, projectId, status: { not: "CANCELLED" } },
    select: {
      allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true,
      teamLeadUserId: true,
      teamLead: { select: { isActive: true, isSuspended: true } },
      projectTeam: { select: { teamLeadUserId: true, active: true, teamLead: { select: { isActive: true, isSuspended: true } } } },
    },
  });
  const effective = assignments.find((a) => isAssignmentEffective(a, effectiveDate));
  if (!effective) return { level: "TEAM_LEAD", type: "PROJECT", userId: null, isActive: false };

  if (effective.teamLeadUserId !== null) {
    return { level: "TEAM_LEAD", type: "PROJECT", userId: effective.teamLeadUserId, isActive: activePersonOccupant(effective.teamLead, effective.teamLeadUserId) };
  }
  if (effective.projectTeam?.active && effective.projectTeam.teamLeadUserId !== null) {
    return { level: "TEAM_LEAD", type: "PROJECT", userId: effective.projectTeam.teamLeadUserId, isActive: activePersonOccupant(effective.projectTeam.teamLead, effective.projectTeam.teamLeadUserId) };
  }
  return { level: "TEAM_LEAD", type: "PROJECT", userId: null, isActive: false };
}

/**
 * Builds the ordered authority chain for `userId`, rooted at (but excluding) their own position,
 * for `projectId` if given. Which hierarchy applies is decided by the user's *home* Department's
 * `kind` -- never by their project assignment's free-text role, and never by a project's
 * department composition. A Development/PMO person asked about without a projectId, or a
 * Shared-Function/unclassified person asked about at all, resolves straight to their home
 * Department's HOD (section 8: project participation never substitutes for functional reporting).
 */
async function buildAuthorityChain(userId: number, projectId: number | undefined, effectiveDate: Date): Promise<AuthorityCandidate[]> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
  if (!user?.departmentId) return [];

  const department = await prisma.department.findUnique({
    where: { id: user.departmentId },
    select: { id: true, hodId: true, kind: true, hod: { select: { isActive: true, isSuspended: true } } },
  });
  if (!department) return [];
  const hod = hodCandidate(department);

  if (!projectId || (department.kind !== "DEVELOPMENT" && department.kind !== "PMO")) {
    return [hod];
  }

  if (department.kind === "DEVELOPMENT") {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { developmentManagerUserId: true, developmentManager: { select: { isActive: true, isSuspended: true } } },
    });
    if (!project) return [hod];
    if (project.developmentManagerUserId === userId) return [hod];

    const dm: AuthorityCandidate = {
      level: "DEVELOPMENT_MANAGER", type: "PROJECT",
      userId: project.developmentManagerUserId,
      isActive: activePersonOccupant(project.developmentManager, project.developmentManagerUserId),
    };
    const leadsATeam = (await prisma.projectTeam.findFirst({ where: { projectId, teamLeadUserId: userId, active: true }, select: { id: true } })) !== null;
    if (leadsATeam) return [dm, hod];

    const teamLead = await responsibleTeamLeadCandidate(userId, projectId, effectiveDate);
    return [teamLead, dm, hod];
  }

  // department.kind === "PMO"
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      projectManagerUserId: true, projectManager: { select: { isActive: true, isSuspended: true } },
      hopUserId: true, hop: { select: { isActive: true, isSuspended: true } },
    },
  });
  if (!project) return [hod];

  const hop: AuthorityCandidate = { level: "HOP", type: "PROJECT", userId: project.hopUserId, isActive: activePersonOccupant(project.hop, project.hopUserId) };
  if (project.hopUserId === userId) return [hod];
  if (project.projectManagerUserId === userId) return [hop, hod];

  const pm: AuthorityCandidate = { level: "PROJECT_MANAGER", type: "PROJECT", userId: project.projectManagerUserId, isActive: activePersonOccupant(project.projectManager, project.projectManagerUserId) };
  return [pm, hop, hod];
}

export interface ResolveReportingAuthorityParams {
  userId: number;
  projectId?: number;
  effectiveDate?: Date;
  /** Free-text hint for callers/telemetry only -- never changes resolution behavior. */
  purpose?: string;
}

/** Central resolver -- do not reproduce this fallback logic anywhere else in the app. */
export async function resolveReportingAuthority(params: ResolveReportingAuthorityParams): Promise<ReportingAuthorityOutcome> {
  const chain = await buildAuthorityChain(params.userId, params.projectId, params.effectiveDate ?? new Date());
  return resolveAuthorityChain(chain);
}

export interface ProjectReportingContext {
  userId: number;
  projectId: number;
  department: { id: number; name: string; hodId: number | null } | null;
  hierarchy: HierarchyRung[];
  immediateAuthority: ReportingAuthorityOutcome;
  fallbackUsed: boolean;
  fallbackDepth: number | null;
  /** READY/READY_WITH_GAPS/BLOCKED for THIS person's reporting chain only -- unrelated to F4's
   * project operational readiness (F2 scoring eligibility), which has no such fallback. */
  readinessState: ReportingReadinessState;
}

/** Richer read contract for UI: the full hierarchy list (including missing rungs), not just the winner. */
export async function resolveProjectReportingContext(userId: number, projectId: number, effectiveDate: Date = new Date()): Promise<ProjectReportingContext> {
  const [chain, user] = await Promise.all([
    buildAuthorityChain(userId, projectId, effectiveDate),
    prisma.user.findUnique({ where: { id: userId }, select: { department: { select: { id: true, name: true, hodId: true } } } }),
  ]);
  const outcome = resolveAuthorityChain(chain);
  return {
    userId,
    projectId,
    department: user?.department ?? null,
    hierarchy: chainToHierarchy(chain),
    immediateAuthority: outcome,
    fallbackUsed: !isReportingAuthorityError(outcome) && outcome.fallbackDepth > 0,
    fallbackDepth: !isReportingAuthorityError(outcome) ? outcome.fallbackDepth : null,
    readinessState: reportingReadinessFromOutcome(outcome),
  };
}
