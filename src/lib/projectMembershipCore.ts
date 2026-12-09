import { isAssignmentEffective, type EffectiveAssignment } from "@/lib/resourceAllocationMath";

export const PROJECT_RELATION_LABEL = {
   RESOURCE: "Resource", TEAM_LEAD: "Team Lead", DEVELOPMENT_MANAGER: "Development Manager",
   PROJECT_MANAGER: "Project Manager", DELIVERY_MANAGER: "Delivery Manager", HEAD_OF_PROGRAM: "Head of Program",
} as const;
export type ProjectRelation = keyof typeof PROJECT_RELATION_LABEL;

export interface ProjectMembershipInput {
   projectManagerUserId?: number | null;
   deliveryManagerUserId?: number | null;
   developmentManagerUserId?: number | null;
   hopUserId?: number | null;
   teams?: { active?: boolean; teamLeadUserId: number | null }[];
   assignments?: (EffectiveAssignment & { userId: number })[];
}

/** Membership includes named leaders without inventing a capacity allocation for them. */
export function projectMemberIds(project: ProjectMembershipInput, now = new Date()): Set<number> {
   const ids = new Set<number>();
   for (const id of [project.projectManagerUserId, project.deliveryManagerUserId, project.developmentManagerUserId, project.hopUserId]) if (id != null) ids.add(id);
   for (const team of project.teams ?? []) if (team.active !== false && team.teamLeadUserId != null) ids.add(team.teamLeadUserId);
   for (const assignment of project.assignments ?? []) if (isAssignmentEffective(assignment, now)) ids.add(assignment.userId);
   return ids;
}

export function projectLeadershipRelations(project: ProjectMembershipInput, userId: number): ProjectRelation[] {
   const result: ProjectRelation[] = [];
   if (project.developmentManagerUserId === userId) result.push("DEVELOPMENT_MANAGER");
   if (project.projectManagerUserId === userId) result.push("PROJECT_MANAGER");
   if (project.deliveryManagerUserId === userId) result.push("DELIVERY_MANAGER");
   if (project.hopUserId === userId) result.push("HEAD_OF_PROGRAM");
   if (project.teams?.some(t => t.active !== false && t.teamLeadUserId === userId)) result.push("TEAM_LEAD");
   return result;
}
