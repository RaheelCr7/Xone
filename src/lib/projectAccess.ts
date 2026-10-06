import "server-only";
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

export type { ProjectViewScope };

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
   /** How the viewer relates to the project. */
   relations: ("RESOURCE" | "TEAM_LEAD" | "DEVELOPMENT_MANAGER")[];
   /** Present only when the viewer has their own assignment(s) here. */
   myAssignments: {
      assignmentId: number;
      allocationPercentage: number;
      startDate: Date;
      plannedReleaseDate: Date | null;
      status: string;
      projectRole: string | null;
      teamLeadName: string | null;
   }[];
}

/** "My Project(s)": projects the viewer is assigned to, leads, or develops-manages. */
export async function getMyProjects(actor: UserWithRole): Promise<MyProjectSummary[]> {
   const [assignments, ledTeams, managed] = await Promise.all([
      prisma.projectResourceAssignment.findMany({
         where: { userId: actor.id, status: { not: "CANCELLED" } },
         include: {
            project: { select: { id: true, projectCode: true, name: true, status: true, developmentManager: { select: { fullName: true } } } },
            teamLead: { select: { fullName: true } },
            projectTeam: { select: { teamLead: { select: { fullName: true } } } },
         },
         orderBy: { startDate: "desc" },
      }),
      prisma.projectTeam.findMany({
         where: { teamLeadUserId: actor.id, active: true },
         include: { project: { select: { id: true, projectCode: true, name: true, status: true, developmentManager: { select: { fullName: true } } } } },
      }),
      prisma.project.findMany({
         where: { developmentManagerUserId: actor.id },
         select: { id: true, projectCode: true, name: true, status: true, developmentManager: { select: { fullName: true } } },
      }),
   ]);

   const byProject = new Map<number, MyProjectSummary>();
   const ensure = (project: { id: number; projectCode: string; name: string; status: string; developmentManager: { fullName: string } | null }) => {
      let entry = byProject.get(project.id);
      if (!entry) {
         entry = {
            projectId: project.id, projectCode: project.projectCode, name: project.name, status: project.status,
            developmentManagerName: project.developmentManager?.fullName ?? null, relations: [], myAssignments: [],
         };
         byProject.set(project.id, entry);
      }
      return entry;
   };
   for (const assignment of assignments) {
      const entry = ensure(assignment.project);
      if (!entry.relations.includes("RESOURCE")) entry.relations.push("RESOURCE");
      entry.myAssignments.push({
         assignmentId: assignment.id,
         allocationPercentage: assignment.allocationPercentage,
         startDate: assignment.startDate,
         plannedReleaseDate: assignment.plannedReleaseDate,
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
      if (!entry.relations.includes("DEVELOPMENT_MANAGER")) entry.relations.push("DEVELOPMENT_MANAGER");
   }
   return [...byProject.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface ProjectViewAssignment {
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
   scope: ProjectViewScope;
   project: {
      id: number; projectCode: string; name: string; clientName: string | null; status: string;
      startDate: Date | null; expectedEndDate: Date | null;
   };
   developmentManager: { id: number; fullName: string } | null;
   /** Empty for an Employee-only viewer (they only see their own Team Lead on their row). */
   teamLeads: { teamId: number; userId: number; fullName: string }[];
   assignments: ProjectViewAssignment[];
}

export async function getProjectViewForActor(actor: UserWithRole, projectId: number, now: Date = new Date()): Promise<ProjectView | null> {
   const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
         developmentManager: { select: { id: true, fullName: true } },
         teams: { where: { active: true }, include: { teamLead: { select: { id: true, fullName: true } } }, orderBy: { name: "asc" } },
      },
   });
   if (!project) return null;

   const rel: ViewerRelationship = {
      userId: actor.id,
      hasOrganizationView: await hasOrganizationView(actor, projectId),
      isDevelopmentManager: project.developmentManagerUserId === actor.id,
      ledTeamIds: project.teams.filter((team) => team.teamLeadUserId === actor.id).map((team) => team.id),
   };
   const assignmentRows = await prisma.projectResourceAssignment.findMany({
      where: { projectId, status: { not: "CANCELLED" } },
      include: {
         user: { select: { id: true, fullName: true, role: { select: { name: true } } } },
         teamLead: { select: { id: true, fullName: true } },
         projectTeam: { select: { teamLead: { select: { id: true, fullName: true } } } },
         successorAssignments: { orderBy: { id: "asc" }, select: { projectId: true, startDate: true } },
      },
      orderBy: [{ startDate: "desc" }],
   });
   const viewerIsAssigned = assignmentRows.some((row) => row.userId === actor.id);
   const scope = computeProjectViewScope(rel, viewerIsAssigned);
   if (!scope) return null;

   const visible = assignmentRows.filter((row) =>
      assignmentVisibleToViewer({ userId: row.userId, projectTeamId: row.projectTeamId, teamLeadUserId: row.teamLeadUserId }, rel, scope));

   const visibleUserIds = [...new Set(visible.map((row) => row.userId))];
   const orgAssignments = visibleUserIds.length === 0 ? [] : await prisma.projectResourceAssignment.findMany({
      where: { userId: { in: visibleUserIds } },
   });
   const effectiveCount = new Map<number, number>();
   for (const row of orgAssignments) {
      if (isAssignmentEffective(row, now)) effectiveCount.set(row.userId, (effectiveCount.get(row.userId) ?? 0) + 1);
   }

   return {
      scope,
      project: {
         id: project.id, projectCode: project.projectCode, name: project.name, clientName: project.clientName,
         status: project.status, startDate: project.startDate, expectedEndDate: project.expectedEndDate,
      },
      developmentManager: project.developmentManager,
      teamLeads: scope.selfOnly ? [] : project.teams
         .filter((team) => team.teamLead)
         .map((team) => ({ teamId: team.id, userId: team.teamLead!.id, fullName: team.teamLead!.fullName })),
      assignments: visible.map((row) => ({
         assignmentId: row.id,
         userId: row.userId,
         fullName: row.user.fullName,
         roleName: row.user.role?.name ?? null,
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
