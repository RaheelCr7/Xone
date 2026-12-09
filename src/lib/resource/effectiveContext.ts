import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { employeeRole } from "@/lib/employeeRole";
import { personRoleRef, userRef } from "@/lib/selects";
/**
 * F1 → F2 contract: effective Resource context for a person on a date.
 *
 * Returns the assignments effective on `effectiveDate` together with the
 * responsible Team Lead (the historical snapshot stored on each assignment),
 * the Development Manager as of that date, and derived Bench / Shared state.
 * Performance (F2) consumes this to resolve scoring ownership; nothing here decides a scorer.
 *
 * F2 additions (minimal): the responsible Team Lead now also reports whether that
 * person is an active user and currently leads an active team on the assignment's
 * project, and a batch variant avoids one round-trip set per person.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { getNoProjectNeededUserIds } from "@/lib/projectRequirementServer";
import {
   buildEffectiveResourceContext,
   type DevelopmentManagerPeriodRow,
   type EffectiveContextAssignmentRow,
   type EffectiveResourceContext,
} from "@/lib/resource/effectiveContextCore";

export type { EffectiveResourceContext, EffectiveAssignmentContext } from "@/lib/resource/effectiveContextCore";

const MAX_BATCH = 2_000;

/** Effective contexts for many people on one date (three queries in total). */
export async function resolveEffectiveResourceContexts(
   userIds: number[],
   effectiveDate: Date = new Date(),
): Promise<Map<number, EffectiveResourceContext>> {
   const ids = [...new Set(userIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   if (ids.length > MAX_BATCH) throw new Error(`Effective context batch exceeds ${MAX_BATCH} users.`);
   const result = new Map<number, EffectiveResourceContext>();
   if (ids.length === 0) return result;

   const assignments = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      // Leadership capacity must not create a new resource scoring/Team Lead ownership chain.
      where: { userId: { in: ids }, isLeadershipBooking: false, status: { not: "CANCELLED" } },
      include: {
         project: { select: { id: true, name: true, projectCode: true, projectManager: { select: personRoleRef }, developmentManager: { select: userRef } } },
         teamLead: { select: { id: true, fullName: true, isActive: true, isSuspended: true } },
         projectTeam: { select: { teamLead: { select: { id: true, fullName: true, isActive: true, isSuspended: true } } } },
      },
      orderBy: { startDate: "asc" },
   }), effectiveDate);
   const projectIds = [...new Set(assignments.map((assignment) => assignment.projectId))];
   const [periods, ledTeams] = projectIds.length === 0 ? [[], []] : await Promise.all([
      prisma.projectDevelopmentManagerPeriod.findMany({
         where: { projectId: { in: projectIds } },
         include: { user: { select: { fullName: true } } },
      }),
      prisma.projectTeam.findMany({
         where: { projectId: { in: projectIds }, active: true, teamLeadUserId: { not: null } },
         select: { projectId: true, teamLeadUserId: true },
      }),
   ]);
   const leads = new Set(ledTeams.map((team) => `${team.projectId}:${team.teamLeadUserId}`));
   const periodRows: DevelopmentManagerPeriodRow[] = periods.map((period) => ({
      projectId: period.projectId, userId: period.userId, fullName: period.user.fullName,
      effectiveFrom: period.effectiveFrom, effectiveTo: period.effectiveTo,
   }));

   const rowsByUser = new Map<number, EffectiveContextAssignmentRow[]>();
   for (const assignment of assignments) {
      const lead = (user: { id: number; fullName: string; isActive: boolean; isSuspended: boolean }) => ({
         userId: user.id,
         fullName: user.fullName,
         isActive: user.isActive && !user.isSuspended,
         leadsProject: leads.has(`${assignment.projectId}:${user.id}`),
      });
      const row: EffectiveContextAssignmentRow = {
         id: assignment.id,
         projectId: assignment.projectId,
         projectCode: assignment.project.projectCode,
         projectName: assignment.project.name,
         projectRole: assignment.projectRole,
         projectManager: assignment.project.projectManager ? { userId: assignment.project.projectManager.id, fullName: assignment.project.projectManager.fullName, roleName: employeeRole(assignment.project.projectManager) } : null,
         projectTeamId: assignment.projectTeamId,
         allocationPercentage: assignment.allocationPercentage,
         startDate: assignment.startDate,
         plannedReleaseDate: assignment.plannedReleaseDate,
         actualReleaseDate: assignment.actualReleaseDate,
         status: assignment.status,
         teamLead: assignment.teamLead ? lead(assignment.teamLead) : null,
         projectTeamLead: assignment.projectTeam?.teamLead ? lead(assignment.projectTeam.teamLead) : null,
         currentDevelopmentManager: assignment.project.developmentManager
            ? { userId: assignment.project.developmentManager.id, fullName: assignment.project.developmentManager.fullName } : null,
      };
      const list = rowsByUser.get(assignment.userId) ?? [];
      list.push(row);
      rowsByUser.set(assignment.userId, list);
   }
   const noProjectNeeded = await getNoProjectNeededUserIds(ids);
   for (const id of ids) result.set(id, buildEffectiveResourceContext(id, effectiveDate, rowsByUser.get(id) ?? [], periodRows, !noProjectNeeded.has(id)));
   return result;
}

export async function resolveEffectiveResourceContext(userId: number, effectiveDate: Date = new Date()): Promise<EffectiveResourceContext> {
   const contexts = await resolveEffectiveResourceContexts([userId], effectiveDate);
   return contexts.get(userId) ?? buildEffectiveResourceContext(userId, effectiveDate, [], []);
}
