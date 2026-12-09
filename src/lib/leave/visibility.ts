/**
 * F3 — who may see whose leave. Visibility never includes the free-text reason
 * (that is decided per request: requester and approver only, see `canReadLeaveReason`).
 *
 *  - organization-wide: Super Admin, canViewAllLeave, canViewAllResources, top-of-hierarchy role
 *  - Team Lead: resources they own through F1 assignment ownership (visibility only)
 *  - Development Manager: resources assigned to projects they manage (read-only)
 *  - everyone: themselves; approvers additionally see requests routed to them
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCapability, isSuperAdmin, type UserWithRole } from "@/lib/auth";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import type { LeaveViewerRelation } from "@/lib/leave/leaveRules";

export interface LeaveScope {
   orgWide: boolean;
   /** Relation per visible user (unused when orgWide). Strongest relation wins. */
   relations: Map<number, LeaveViewerRelation>;
}

const isOrgWideLeaveViewer = (actor: UserWithRole): boolean =>
   isSuperAdmin(actor) || actor.role?.isTopOfHierarchy === true || hasCapability(actor, "canViewAllLeave") || hasCapability(actor, "canViewAllResources");

export async function getLeaveScope(actor: UserWithRole, now: Date = new Date()): Promise<LeaveScope> {
   const relations = new Map<number, LeaveViewerRelation>();
   relations.set(actor.id, "SELF");
   if (isOrgWideLeaveViewer(actor)) return { orgWide: true, relations };

   const rows = await prisma.projectResourceAssignment.findMany({
      where: {
         status: { not: "CANCELLED" },
         OR: [
            { teamLeadUserId: actor.id },
            { teamLeadUserId: null, projectTeam: { teamLeadUserId: actor.id, active: true } },
            { project: { OR: [{ developmentManagerUserId: actor.id }, { projectManagerUserId: actor.id }, { deliveryManagerUserId: actor.id }, { hopUserId: actor.id }] } },
         ],
      },
      select: { userId: true, status: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, teamLeadUserId: true, projectTeam: { select: { teamLeadUserId: true } }, project: { select: { developmentManagerUserId: true, projectManagerUserId: true, deliveryManagerUserId: true, hopUserId: true } } },
   });
   for (const row of rows) {
      const current = isAssignmentEffective(row, row.startDate > now ? row.startDate : now);
      if (!current || row.userId === actor.id) continue;
      const ownsAsTeamLead = row.teamLeadUserId === actor.id || (row.teamLeadUserId === null && row.projectTeam?.teamLeadUserId === actor.id);
      const leadsProject = [row.project.projectManagerUserId, row.project.deliveryManagerUserId, row.project.hopUserId].includes(actor.id);
      const relation: LeaveViewerRelation | null = ownsAsTeamLead ? "TEAM_LEAD" : row.project.developmentManagerUserId === actor.id ? "DEVELOPMENT_MANAGER" : leadsProject ? "PROJECT_LEADER" : null;
      if (relation && !relations.has(row.userId)) relations.set(row.userId, relation);
      else if (relation === "TEAM_LEAD") relations.set(row.userId, "TEAM_LEAD");
   }
   return { orgWide: false, relations };
}

/** Subset of `userIds` whose leave the actor may see (no reasons). */
export async function authorizeLeaveTargets(actor: UserWithRole, userIds: number[]): Promise<number[]> {
   const scope = await getLeaveScope(actor);
   return scope.orgWide ? [...new Set(userIds)] : [...new Set(userIds)].filter((id) => scope.relations.has(id));
}

export function relationTo(scope: LeaveScope, userId: number): LeaveViewerRelation | null {
   return scope.relations.get(userId) ?? (scope.orgWide ? "ORGANIZATION" : null);
}
