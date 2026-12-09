import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { prisma } from "@/lib/prisma";
import { userRef } from "@/lib/selects";
import { computeAutomaticTotalAllocation as computeTotalAllocation, isAssignmentEffective } from "@/lib/resourceAllocationMath";

/** Reads behind the admin project page, so the page itself holds no queries. */

/** People who can be assigned, named as a lead or a manager: active and not suspended. */
export async function listAssignablePeople() {
   const people = await withAutomaticRelations(await prisma.user.findMany({
      where: { isActive: true, isSuspended: false },
      select: { id: true, fullName: true, role: { select: { name: true } }, projectAssignments: { select: { id: true,
         allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true,
      } } },
      orderBy: { fullName: "asc" },
   }));
   const now = new Date();
   return people.map(({ projectAssignments, ...person }) => {
      const currentAllocation = computeTotalAllocation(projectAssignments, now);
      return { ...person, currentAllocation, availableCapacity: Math.max(0, 100 - currentAllocation) };
   });
}

/** Other live projects a person could be moved to, with the Team Leads who could receive them. */
export async function listMoveTargets(excludeProjectId: number) {
   return withAutomaticRelations(prisma.project.findMany({
      where: { id: { not: excludeProjectId }, status: { in: ["ACTIVE", "PLANNED"] } },
      select: { id: true, name: true, developmentManagerUserId: true, teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLead: { select: userRef } } } },
      orderBy: { name: "asc" },
   }));
}

/** How many assignments, across every project, are in effect for each of these people right now. */
export async function countEffectiveAssignmentsByUser(userIds: number[], now: Date): Promise<Map<number, number>> {
   const counts = new Map<number, number>();
   if (userIds.length === 0) return counts;
   const rows = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({ where: { userId: { in: userIds }, status: { not: "CANCELLED" } } }));
   for (const row of rows) if (isAssignmentEffective(row, now)) counts.set(row.userId, (counts.get(row.userId) ?? 0) + 1);
   return counts;
}
