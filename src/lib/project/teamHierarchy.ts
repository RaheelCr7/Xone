import type { ProjectView } from "@/lib/projectAccess";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { projectReleaseBoundary } from "@/lib/resource/releaseDates";

/** Read only grouping of the already-authorized project view. */
export function projectTeamHierarchy(view: ProjectView, now = new Date()) {
   if (view.scope.selfOnly) return [];
   const leaders = new Set([view.developmentManager?.id, view.deliveryManager?.id, view.projectManager?.id, ...view.teamLeads.map(lead => lead.userId)]);
   const groups = new Map<number | null, { leadId: number | null; leadName: string; roleName: string; members: { userId: number; name: string; role: string; share: number; upcoming: boolean }[] }>();
   for (const lead of view.teamLeads) groups.set(lead.userId, { leadId: lead.userId, leadName: lead.fullName, roleName: lead.roleName ?? "Role not set", members: [] });
   for (const row of view.assignments) {
      if (leaders.has(row.userId) || row.status === "RELEASED" || row.status === "CANCELLED") continue;
      if (!isAssignmentEffective({ ...row, plannedReleaseDate: projectReleaseBoundary(row.plannedReleaseDate, view.project.expectedEndDate) }, row.startDate > now ? row.startDate : now)) continue;
      const leadId = row.teamLeadUserId;
      if (!groups.has(leadId)) groups.set(leadId, { leadId, leadName: row.teamLeadName ?? "No Head assigned", roleName: view.people.find(person => person.userId === leadId)?.roleName ?? "Role not set", members: [] });
      const group = groups.get(leadId)!;
      if (!group.members.some(member => member.userId === row.userId)) group.members.push({ userId: row.userId, name: row.fullName, role: row.roleName || "Role not set", share: row.allocationPercentage, upcoming: row.startDate > now });
   }
   return [...groups.values()].map(group => ({ ...group, members: group.members.sort((a, b) => a.name.localeCompare(b.name)) }));
}
