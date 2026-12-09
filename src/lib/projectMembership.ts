import { personRoleRef } from "@/lib/selects";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { prisma } from "@/lib/prisma";
import { projectLeadershipRelations, projectMemberIds } from "@/lib/projectMembershipCore";

export async function getProjectMemberCounts(projectIds: number[], now = new Date()) {
   if (!projectIds.length) return new Map<number, number>();
   const projects = await withAutomaticRelations(await prisma.project.findMany({ where: { id: { in: projectIds } }, select: {
      id: true, developmentManagerUserId: true, projectManagerUserId: true, deliveryManagerUserId: true, hopUserId: true,
      teams: { where: { active: true }, select: { teamLeadUserId: true, teamLead: { select: personRoleRef } } },
      assignments: { select: { id: true, userId: true, startDate: true, status: true, allocationPercentage: true, plannedReleaseDate: true, actualReleaseDate: true } },
   } }));
   return new Map((projects ?? []).map(p => [p.id, projectMemberIds(p, now).size]));
}

export async function getLeadershipProjects(userId: number, now = new Date()) {
   const projects = await withAutomaticRelations(await prisma.project.findMany({
      where: { OR: [
         { developmentManagerUserId: userId }, { projectManagerUserId: userId },
         { deliveryManagerUserId: userId }, { hopUserId: userId },
         { teams: { some: { active: true, teamLeadUserId: userId } } },
      ] },
      select: {
         id: true, projectCode: true, name: true, status: true,
         developmentManagerUserId: true, projectManagerUserId: true, deliveryManagerUserId: true, hopUserId: true,
         developmentManager: { select: personRoleRef },
         projectManager: { select: personRoleRef },
         teams: { where: { active: true }, select: { teamLeadUserId: true, teamLead: { select: personRoleRef } } },
         assignments: { select: { id: true, userId: true, startDate: true, status: true, allocationPercentage: true, plannedReleaseDate: true, actualReleaseDate: true } },
      }, orderBy: { name: "asc" },
   }));
   return (projects ?? []).map(project => ({ ...project, relations: projectLeadershipRelations(project, userId), peopleCount: projectMemberIds(project, now).size }));
}
