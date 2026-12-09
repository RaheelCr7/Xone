import { employeeRole } from "@/lib/employeeRole";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { projectReleaseBoundary, releaseDateForDisplay } from "@/lib/resource/releaseDates";
import { personRoleRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import {
   assignmentVisibleToViewer,
   computeProjectViewScope,
   type ProjectViewScope,
   type ViewerRelationship,
} from "@/lib/projectAccessRules";
import { getUserProjectScopeOverride } from "@/lib/projectScope";
import { getLeadershipProjects, getProjectMemberCounts } from "@/lib/projectMembership";
import { projectMemberIds, projectLeadershipRelations, PROJECT_RELATION_LABEL, type ProjectRelation } from "@/lib/projectMembershipCore";

/** Org-wide-view capability, narrowed by the viewer's own UserProjectScope override if they have one. */
async function hasOrganizationView(actor: UserWithRole, projectId: number): Promise<boolean> {
   if (!hasCapability(actor, "canViewAllResources") && !hasCapability(actor, "canViewProjects")) return false;
   const override = await getUserProjectScopeOverride(actor.id);
   return override === null || override.includes(projectId);
}

export interface MyProjectSummary {
   projectId: number;
   projectCode: string;
   name: string;
   status: string;
   developmentManagerName: string | null;
   developmentManagerRole?: string;
   employeeRole?: string;
   teamLeadRoles?: { fullName: string; roleName: string }[];
   teamLeadNames: string[];
   /** How the viewer relates to the project. */
   relations: ProjectRelation[];
   peopleCount: number;
   /** Present only when the viewer has their own assignment(s) here. */
   myAssignments: {
      assignmentId: number;
      allocationPercentage: number;
      startDate: Date;
      plannedReleaseDate: Date | null;
      status: string;
      projectRole: string | null;
      teamLeadName: string | null;
      releaseDate?: Date | null;
      isLeadershipBooking: boolean;
   }[];
}

/** "My Project(s)": projects the viewer is assigned to, leads, or develops-manages. */
export async function getMyProjects(actor: UserWithRole, now = new Date()): Promise<MyProjectSummary[]> {
   const [assignments, ledTeams, managed] = await Promise.all([
      withAutomaticRelations(prisma.projectResourceAssignment.findMany({
         where: { userId: actor.id, status: { not: "CANCELLED" } },
         include: {
            project: { select: { id: true, projectCode: true, name: true, status: true, expectedEndDate: true, developmentManager: { select: personRoleRef }, teams: { where: { active: true }, select: { teamLead: { select: personRoleRef } } } } },
            teamLead: { select: personRoleRef },
            projectTeam: { select: { teamLead: { select: personRoleRef } } },
         },
         orderBy: { startDate: "desc" },
      })),
      prisma.projectTeam.findMany({
         where: { teamLeadUserId: actor.id, active: true },
         include: { project: { select: { id: true, projectCode: true, name: true, status: true, expectedEndDate: true, developmentManager: { select: personRoleRef }, teams: { where: { active: true }, select: { teamLead: { select: personRoleRef } } } } } },
      }),
      getLeadershipProjects(actor.id),
   ]);

   const byProject = new Map<number, MyProjectSummary>();
   const ensure = (project: { id: number; projectCode: string; name: string; status: string; developmentManager: { fullName: string; role?: { name: string } | null; jobTitle?: string | null } | null; teams?: { teamLead?: { fullName: string; role?: { name: string } | null; jobTitle?: string | null } | null }[] }) => {
      let entry = byProject.get(project.id);
      if (!entry) {
         entry = {
            projectId: project.id, projectCode: project.projectCode, name: project.name, status: project.status,
            developmentManagerRole: employeeRole(project.developmentManager), employeeRole: employeeRole(actor), teamLeadRoles: [], developmentManagerName: project.developmentManager?.fullName ?? null, teamLeadNames: [], relations: [], peopleCount: 0, myAssignments: [],
         };
         byProject.set(project.id, entry);
      }
      entry.teamLeadNames = [...new Set([...entry.teamLeadNames, ...(project.teams ?? []).flatMap(team => team.teamLead ? [team.teamLead.fullName] : [])])];
      entry.teamLeadRoles = entry.teamLeadNames.map(fullName => {
         const person = (project.teams ?? []).find(team => team.teamLead?.fullName === fullName)?.teamLead;
         return { fullName, roleName: person ? employeeRole(person) : entry!.teamLeadRoles?.find(lead => lead.fullName === fullName)?.roleName ?? "Role not set" };
      });
      return entry;
   };
   for (const assignment of assignments) {
      // Keep current and upcoming commitments here; released records remain in history.
      const effectiveAt = assignment.startDate > now ? assignment.startDate : now;
      if (!isAssignmentEffective({ ...assignment, plannedReleaseDate: projectReleaseBoundary(assignment.plannedReleaseDate, assignment.project.expectedEndDate) }, effectiveAt)) continue;
      const entry = ensure(assignment.project);
      if (!assignment.isLeadershipBooking && !entry.relations.includes("RESOURCE")) entry.relations.push("RESOURCE");
      entry.myAssignments.push({
         assignmentId: assignment.id,
         isLeadershipBooking: assignment.isLeadershipBooking,
         allocationPercentage: assignment.allocationPercentage,
         startDate: assignment.startDate,
         plannedReleaseDate: assignment.plannedReleaseDate,
         releaseDate: releaseDateForDisplay(assignment.plannedReleaseDate, assignment.project.expectedEndDate),
         status: assignment.status,
         projectRole: assignment.projectRole,
         teamLeadName: assignment.teamLead?.fullName ?? assignment.projectTeam?.teamLead?.fullName ?? null,
      });
   }
   for (const team of ledTeams) {
      const entry = ensure(team.project);
      if (!entry.relations.includes("TEAM_LEAD")) entry.relations.push("TEAM_LEAD");
   }
   for (const project of managed) {
      const entry = ensure(project);
      for (const relation of project.relations) if (!entry.relations.includes(relation)) entry.relations.push(relation);
   }
   const counts = await getProjectMemberCounts([...byProject.keys()]);
   return [...byProject.values()].map(p => {
      const teamLeadNames = p.relations.some(r => r !== "RESOURCE") || hasCapability(actor, "canViewProjects") || hasCapability(actor, "canViewAllResources") ? p.teamLeadNames : [...new Set(p.myAssignments.flatMap(a => a.teamLeadName ? [a.teamLeadName] : []))];
      return { ...p, teamLeadNames, teamLeadRoles: p.teamLeadRoles?.filter(lead => teamLeadNames.includes(lead.fullName)), peopleCount: counts.get(p.projectId) ?? 0 };
   }).sort((a, b) => a.name.localeCompare(b.name));
}

interface ProjectViewAssignment {
   assignmentId: number;
   userId: number;
   fullName: string;
   roleName: string | null;
   projectRole: string | null;
   teamLeadUserId: number | null;
   teamLeadName: string | null;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   actualReleaseDate: Date | null;
   status: string;
   /** Derived: this resource has 2+ effective assignments across the organization today. */
   isShared: boolean;
   /** Derived: starts after today. */
   isFuture: boolean;
   /** Set when a successor assignment continues this resource elsewhere (move / Team Lead change). */
   continuesTo: { projectId: number; startDate: Date } | null;
}

export interface ProjectView {
   peopleCount: number;
   people: { userId: number; fullName: string; roleName?: string; roles: string[]; allocationPercentage: number | null }[];
   scope: ProjectViewScope;
   project: {
      id: number; projectCode: string; name: string; clientName: string | null; status: string;
      startDate: Date | null; expectedEndDate: Date | null;
   };
   developmentManager: { id: number; fullName: string; roleName?: string } | null;
   deliveryManager: { id: number; fullName: string; roleName?: string } | null;
   projectManager: { id: number; fullName: string; roleName?: string } | null;
   /** Empty for an Employee-only viewer (they only see their own Team Lead on their row). */
   teamLeads: { teamId: number; userId: number; fullName: string; roleName?: string }[];
   assignments: ProjectViewAssignment[];
}

export async function getProjectViewForActor(actor: UserWithRole, projectId: number, now: Date = new Date()): Promise<ProjectView | null> {
   const project = await withAutomaticRelations(await prisma.project.findUnique({
      where: { id: projectId },
      include: {
         developmentManager: { select: personRoleRef },
         projectManager: { select: personRoleRef },
         deliveryManager: { select: personRoleRef },
         hop: { select: personRoleRef },
         teams: { where: { active: true }, include: { teamLead: { select: personRoleRef } }, orderBy: { name: "asc" } },
      },
   }));
   if (!project) return null;

   const rel: ViewerRelationship = {
      userId: actor.id,
      hasOrganizationView: await hasOrganizationView(actor, projectId),
      isDevelopmentManager: project.developmentManagerUserId === actor.id,
      isProjectManager: project.projectManagerUserId === actor.id || project.deliveryManagerUserId === actor.id || project.hopUserId === actor.id,
      ledTeamIds: project.teams.filter((team) => team.teamLeadUserId === actor.id).map((team) => team.id),
   };
   const assignmentRows = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { projectId, status: { not: "CANCELLED" } },
      include: {
         user: { select: { id: true, fullName: true, jobTitle: true, role: { select: { name: true } } } },
         teamLead: { select: personRoleRef },
         projectTeam: { select: { teamLead: { select: personRoleRef } } },
         successorAssignments: { orderBy: { id: "asc" }, select: { projectId: true, startDate: true } },
      },
      orderBy: [{ startDate: "desc" }],
   }));
   const viewerIsAssigned = assignmentRows.some((row) => row.userId === actor.id && isAssignmentEffective({ ...row, plannedReleaseDate: projectReleaseBoundary(row.plannedReleaseDate, project.expectedEndDate) }, row.startDate > now ? row.startDate : now));
   const scope = computeProjectViewScope(rel, viewerIsAssigned);
   if (!scope) return null;

   const visible = assignmentRows.filter((row) =>
      assignmentVisibleToViewer({ userId: row.userId, projectTeamId: row.projectTeamId, teamLeadUserId: row.teamLeadUserId }, rel, scope));

   const visibleUserIds = [...new Set(visible.map((row) => row.userId))];
   const orgAssignments = visibleUserIds.length === 0 ? [] : await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId: { in: visibleUserIds } },
   }));
   const effectiveCount = new Map<number, number>();
   for (const row of orgAssignments) {
      if (isAssignmentEffective(row, now)) effectiveCount.set(row.userId, (effectiveCount.get(row.userId) ?? 0) + 1);
   }

   const memberIds = projectMemberIds({ ...project, assignments: assignmentRows }, now);
   const names = new Map<number, string>();
   const roleNames = new Map<number, string>();
   for (const person of [project.developmentManager, project.projectManager, project.deliveryManager, project.hop, ...project.teams.map(t => t.teamLead)]) if (person) { names.set(person.id, person.fullName); roleNames.set(person.id, employeeRole(person)); }
   for (const row of assignmentRows) { names.set(row.userId, row.user.fullName); roleNames.set(row.userId, employeeRole(row.user)); }
   const people = [...memberIds].map(userId => {
      const currentAssignments = assignmentRows.filter(row => row.userId === userId && isAssignmentEffective(row, now));
      const roles: string[] = projectLeadershipRelations(project, userId).map(role => PROJECT_RELATION_LABEL[role]);
      for (const row of currentAssignments) {
         if (row.isLeadershipBooking) continue;
         const role = row.projectRole || "Resource";
         if (!roles.includes(role)) roles.push(role);
      }
      const bookings = currentAssignments.length ? currentAssignments : visible.filter(row => row.userId === userId && row.status === "PLANNED" && row.startDate > now);
      return { userId, fullName: names.get(userId) ?? "Unknown person", roleName: roleNames.get(userId) ?? "Role not set", roles, allocationPercentage: !scope.selfOnly && bookings.length ? Math.round(bookings.reduce((total, row) => total + row.allocationPercentage, 0) * 100) / 100 : null };
   }).sort((a, b) => a.fullName.localeCompare(b.fullName));

   return {
      peopleCount: memberIds.size,
      people,
      scope,
      project: {
         id: project.id, projectCode: project.projectCode, name: project.name, clientName: project.clientName,
         status: project.status, startDate: project.startDate, expectedEndDate: project.expectedEndDate,
      },
      developmentManager: project.developmentManager ? { ...project.developmentManager, roleName: employeeRole(project.developmentManager) } : null,
      deliveryManager: project.deliveryManager ? { ...project.deliveryManager, roleName: employeeRole(project.deliveryManager) } : null,
      projectManager: project.projectManager ? { ...project.projectManager, roleName: employeeRole(project.projectManager) } : null,
      teamLeads: scope.selfOnly ? [] : project.teams
         .filter((team) => team.teamLead)
         .map((team) => ({ teamId: team.id, userId: team.teamLead!.id, fullName: team.teamLead!.fullName, roleName: employeeRole(team.teamLead) })),
      assignments: visible.map((row) => ({
         assignmentId: row.id,
         userId: row.userId,
         fullName: row.user.fullName,
         roleName: employeeRole(row.user),
         projectRole: row.projectRole,
         teamLeadUserId: row.teamLead?.id ?? row.projectTeam?.teamLead?.id ?? null,
         teamLeadName: row.teamLead?.fullName ?? row.projectTeam?.teamLead?.fullName ?? null,
         allocationPercentage: row.allocationPercentage,
         startDate: row.startDate,
         plannedReleaseDate: row.plannedReleaseDate,
         actualReleaseDate: row.actualReleaseDate,
         status: row.status,
         isShared: (effectiveCount.get(row.userId) ?? 0) >= 2,
         isFuture: row.startDate.getTime() > now.getTime(),
         continuesTo: row.successorAssignments[0]
            ? { projectId: row.successorAssignments[0].projectId, startDate: row.successorAssignments[0].startDate }
            : null,
      })),
   };
}
