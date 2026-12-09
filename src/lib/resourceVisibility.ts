import { isAssignmentEffective, type EffectiveAssignment } from "@/lib/resourceAllocationMath";
import { projectReleaseBoundary } from "@/lib/resource/releaseDates";

export interface VisibilityProject {
   id: number;
   status: string;
   expectedEndDate: Date | null;
   developmentManagerUserId: number | null;
   projectManagerUserId: number | null;
   deliveryManagerUserId: number | null;
   hopUserId: number | null;
   teams: { active?: boolean; teamLeadUserId: number | null }[];
   assignments: (EffectiveAssignment & { userId: number })[];
}
/** Only current/upcoming project membership grants project-wise resource visibility. */
export function visibleProjectResourceIds(projects: VisibilityProject[], actorId: number, now = new Date(), allowedProjectIds?: number[]): number[] {
   const visible = new Set([actorId]);
   for (const project of projects) {
      if (["COMPLETED", "CANCELLED"].includes(project.status)) continue;
      const end = projectReleaseBoundary(null, project.expectedEndDate);
      if (end && end <= now) continue;
      const leaders = [project.developmentManagerUserId, project.projectManagerUserId, project.deliveryManagerUserId, project.hopUserId, ...project.teams.filter(team => team.active !== false).map(team => team.teamLeadUserId)].filter((id): id is number => id != null);
      const booked = project.assignments.filter(row => row.status !== "RELEASED" && row.allocationPercentage > 0 && isAssignmentEffective({ ...row, plannedReleaseDate: projectReleaseBoundary(row.plannedReleaseDate, project.expectedEndDate) }, row.startDate > now ? row.startDate : now)).map(row => row.userId);
      const currentLeaders = leaders.filter(id => !project.assignments.some(row => row.userId === id) || booked.includes(id));
      if (allowedProjectIds ? !allowedProjectIds.includes(project.id) : !currentLeaders.includes(actorId) && !booked.includes(actorId)) continue;
      for (const id of [...currentLeaders, ...booked]) visible.add(id);
   }
   return [...visible];
}
