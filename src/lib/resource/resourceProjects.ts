import { syncProjectDepartments } from "@/lib/reporting/projectDepartments";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { personRoleRef, userRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import type { Prisma, Project, ProjectStatus } from "@/generated/prisma/client";
import { LeadershipRuleError, assertProjectReady, evaluateProjectReadiness } from "@/lib/projectLeadershipRules";
import { addTeamLeadInTransaction } from "@/lib/resourceTeams";
import { assertEligibleProjectManager } from "@/lib/project/projectManagers";
import { projectMemberIds } from "@/lib/projectMembershipCore";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { syncLeadershipAllocations } from "@/lib/project/leadershipAllocations";

export type { Project, ProjectStatus };

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   ON_HOLD: "On hold",
   COMPLETED: "Completed",
   CANCELLED: "Cancelled",
};

export interface ProjectListItem {
   id: number;
   projectCode: string;
   name: string;
   clientName: string | null;
   startDate: Date | null;
   expectedEndDate: Date | null;
   status: ProjectStatus;
   pmName: string | null;
   developmentManagerName: string | null;
   teamLeadCount: number;
   resourceCount: number;
   currentPeople: string[];
   unitId: number | null;
   unitName: string | null;
   unitTone: string;
   allocatedPercent: number;
   allocatedFte?: number;
}

export async function getAllProjects(): Promise<ProjectListItem[]> {
   const projects = await withAutomaticRelations(prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      include: {
         departments: { where: { active: true }, select: { departmentId: true, department: { select: { id: true, name: true } } } },
         projectManager: { select: userRef },
         developmentManager: { select: userRef },
         deliveryManager: { select: userRef },
         hop: { select: userRef },
         unit: { select: { id: true, name: true, tone: true } },
         teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLeadUserId: true, teamLead: { select: userRef } } },
         assignments: {
            where: { status: { not: "CANCELLED" } },
            select: { id: true, userId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true, user: { select: { fullName: true } } },
         },
      },
   }));

   const now = new Date();
   return projects.map((p) => {
      const members = projectMemberIds(p, now);
      const names = new Map(p.assignments.map(a => [a.userId, a.user.fullName]));
      for (const person of [p.projectManager, p.developmentManager, p.deliveryManager, p.hop, ...p.teams.map(t => t.teamLead)]) if (person) names.set(person.id, person.fullName);
      const effective = p.assignments.filter(a => isAssignmentEffective(a, now));
      return {
         id: p.id,
         projectCode: p.projectCode,
         name: p.name,
         clientName: p.clientName,
         startDate: p.startDate,
         expectedEndDate: p.expectedEndDate,
         status: p.status,
         pmName: p.projectManager?.fullName ?? null,
         developmentManagerName: p.developmentManager?.fullName ?? null,
         teamLeadCount: new Set((p.teams ?? []).map((team) => team.teamLeadUserId)).size,
         resourceCount: members.size,
         currentPeople: [...members].map(id => names.get(id) ?? "Unknown person"),
         unitId: p.unit?.id ?? null,
         unitName: p.unit?.name ?? null,
         unitTone: p.unit?.tone ?? "gray",
         allocatedPercent: effective.length === 0 ? 0 : Math.round(effective.reduce((sum, a) => sum + a.allocationPercentage, 0) / new Set(effective.map((a) => a.userId)).size * 100) / 100,
         allocatedFte: Math.round(effective.reduce((sum, a) => sum + a.allocationPercentage, 0)) / 100,
      };
   });
}

export async function getProjectById(projectId: number) {
   return withAutomaticRelations(prisma.project.findUnique({
      where: { id: projectId },
      include: {
         departments: { where: { active: true }, select: { departmentId: true, department: { select: { id: true, name: true } } } },
         projectManager: { select: personRoleRef },
         deliveryManager: { select: personRoleRef },
         developmentManager: { select: personRoleRef },
         hop: { select: personRoleRef },
         unit: { select: { id: true, name: true, tone: true } },
         teams: {
            where: { active: true },
            include: {
               teamLead: { select: personRoleRef },
               _count: { select: { assignments: true } },
            },
            orderBy: { name: "asc" },
         },
         assignments: {
            where: { status: { not: "CANCELLED" } },
            include: {
               user: { select: { id: true, fullName: true, jobTitle: true, reportsTo: { select: personRoleRef }, role: { select: { name: true } } } },
               projectTeam: { select: { id: true, name: true } },
               teamLead: { select: personRoleRef },
               successorAssignments: { where: { status: { not: "CANCELLED" } }, orderBy: { id: "asc" }, select: { id: true, projectId: true, startDate: true, status: true } },
            },
            orderBy: { startDate: "desc" },
         },
      },
   }));
}

async function assertActiveUser(tx: Prisma.TransactionClient, userId: number, label: string): Promise<void> {
   const user = await tx.user.findUnique({ where: { id: userId }, select: { isActive: true, isSuspended: true } });
   if (!user || !user.isActive || user.isSuspended) throw new LeadershipRuleError(`${label} must be an active user.`);
}

export async function createProject(data: {
   projectCode: string;
   name: string;
   clientName?: string | null;
   description?: string | null;
   projectManagerUserId?: number | null;
   deliveryManagerUserId?: number | null;
   developmentManagerUserId?: number | null;
   unitId?: number | null;
   initialTeamLeadUserIds?: number[];
   departmentIds?: number[];
   leadershipAllocationPercentages?: Record<string, number>;
   startDate?: Date | null;
   expectedEndDate?: Date | null;
   createdBy?: number | null;
}): Promise<Project> {
   const teamLeadIds = [...new Set(data.initialTeamLeadUserIds ?? [])];
   // A project is operationally ACTIVE only with a Development Manager and at least
   // one Team Lead; otherwise it is created in the PLANNED (setup) state.
   const readiness = evaluateProjectReadiness({ developmentManagerUserId: data.developmentManagerUserId ?? null, activeTeamLeadIds: teamLeadIds });
   return prisma.$transaction(async (tx) => {
      if (data.projectManagerUserId != null) await assertEligibleProjectManager(tx, data.projectManagerUserId);
      if (data.developmentManagerUserId != null) await assertActiveUser(tx, data.developmentManagerUserId, "The Development Manager");
      const project = await tx.project.create({ data: {
         projectCode: data.projectCode,
         name: data.name,
         clientName: data.clientName ?? null,
         description: data.description ?? null,
         projectManagerUserId: data.projectManagerUserId ?? null,
         deliveryManagerUserId: data.deliveryManagerUserId ?? null,
         developmentManagerUserId: data.developmentManagerUserId ?? null,
         unitId: data.unitId ?? null,
         startDate: data.startDate ?? null,
         expectedEndDate: data.expectedEndDate ?? null,
         status: readiness.ready ? "ACTIVE" : "PLANNED",
         createdBy: data.createdBy ?? null,
         updatedBy: data.createdBy ?? null,
      } });
      if (data.departmentIds !== undefined) await syncProjectDepartments(tx, project.id, data.departmentIds, data.createdBy ?? null);
      if (data.developmentManagerUserId != null) {
         await tx.projectDevelopmentManagerPeriod.create({ data: {
            projectId: project.id, userId: data.developmentManagerUserId, effectiveFrom: new Date(), changedByUserId: data.createdBy ?? null,
         } });
      }
      for (const teamLeadUserId of teamLeadIds) {
         await addTeamLeadInTransaction(tx, { projectId: project.id, teamLeadUserId, actorId: data.createdBy ?? null, skipAllocationSync: true });
      }
      await syncLeadershipAllocations(tx, project.id, data.createdBy ?? null, data.leadershipAllocationPercentages);
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: data.createdBy ?? null, action: "PROJECT_CREATED", details: `Created project "${data.name}" (${data.projectCode}) as ${readiness.ready ? "ACTIVE" : "PLANNED"}.` });
      return project;
   }, { isolationLevel: "Serializable" });
}

export async function updateProject(
   projectId: number,
   data: Partial<{
      projectCode: string;
      name: string;
      clientName: string | null;
      description: string | null;
      projectManagerUserId: number | null;
      deliveryManagerUserId: number | null;
      developmentManagerUserId: number | null;
      hopUserId: number | null;
      unitId: number | null;
      startDate: Date | null;
      expectedEndDate: Date | null;
      actualEndDate: Date | null;
      status: ProjectStatus;
      leadershipAllocationPercentages: Record<string, number>;
      departmentIds: number[];
   }>,
   updatedBy?: number | null,
): Promise<Project> {
   const { developmentManagerUserId, projectManagerUserId, hopUserId, leadershipAllocationPercentages, departmentIds, ...rest } = data;
   const touchesLeadership = developmentManagerUserId !== undefined || rest.status === "ACTIVE";
   return prisma.$transaction(async (tx) => {
      if (rest.expectedEndDate) {
         const firstFreeDay = new Date(rest.expectedEndDate.getTime() + 86_400_000);
         const conflict = await tx.projectResourceAssignment.findFirst({ where: { projectId, status: { in: ["PLANNED", "ACTIVE", "RELEASE_SCHEDULED"] }, AND: [{ OR: [{ isLeadershipBooking: false }, { status: "RELEASE_SCHEDULED" }] }, { OR: [{ plannedReleaseDate: { gte: firstFreeDay } }, { startDate: { gte: firstFreeDay } }] }] }, select: { id: true } });
         if (conflict) throw new LeadershipRuleError("An assignment starts or releases after this project end date. Update its dates before shortening the project.");
      }
      let previousProjectManager: number | null | undefined;
      let previousHop: number | null | undefined;
      if (projectManagerUserId !== undefined || hopUserId !== undefined) {
         const current = await tx.project.findUnique({ where: { id: projectId }, select: { projectManagerUserId: true, hopUserId: true } });
         if (!current) throw new LeadershipRuleError("Project not found.");
         previousProjectManager = current.projectManagerUserId;
         previousHop = current.hopUserId;
         if (projectManagerUserId != null && projectManagerUserId !== current.projectManagerUserId) await assertEligibleProjectManager(tx, projectManagerUserId);
         if (hopUserId != null) await assertActiveUser(tx, hopUserId, "The Head of Program");
      }
      let previousDevelopmentManager: number | null = null;
      if (touchesLeadership) {
         await tx.$queryRaw`SELECT id FROM Project WHERE id = ${projectId} FOR UPDATE`;
         const current = await tx.project.findUnique({ where: { id: projectId }, select: { status: true, developmentManagerUserId: true } });
         if (!current) throw new LeadershipRuleError("Project not found.");
         previousDevelopmentManager = current.developmentManagerUserId;
         const finalDevelopmentManager = developmentManagerUserId === undefined ? current.developmentManagerUserId : developmentManagerUserId;
         const finalStatus = rest.status ?? current.status;
         if (developmentManagerUserId === null && current.status === "ACTIVE" && finalStatus === "ACTIVE") {
            throw new LeadershipRuleError("An active project must keep exactly one Development Manager; choose a replacement instead of clearing it.");
         }
         if (developmentManagerUserId != null) await assertActiveUser(tx, developmentManagerUserId, "The Development Manager");
         if (finalStatus === "ACTIVE" && (current.status !== "ACTIVE" || developmentManagerUserId !== undefined)) {
            const leads = await tx.projectTeam.findMany({ where: { projectId, active: true, teamLeadUserId: { not: null } }, select: { teamLeadUserId: true } });
            assertProjectReady({
               developmentManagerUserId: finalDevelopmentManager,
               activeTeamLeadIds: [...new Set(leads.map((team) => team.teamLeadUserId as number))],
            });
         }
         if (developmentManagerUserId !== undefined && developmentManagerUserId !== current.developmentManagerUserId) {
            const now = new Date();
            await tx.projectDevelopmentManagerPeriod.updateMany({ where: { projectId, effectiveTo: null }, data: { effectiveTo: now } });
            if (developmentManagerUserId !== null) {
               await tx.projectDevelopmentManagerPeriod.create({ data: { projectId, userId: developmentManagerUserId, effectiveFrom: now, changedByUserId: updatedBy ?? null } });
            }
         }
      }
      const project = await tx.project.update({
         where: { id: projectId },
         data: {
            ...rest,
            ...(developmentManagerUserId !== undefined ? { developmentManagerUserId } : {}),
            ...(projectManagerUserId !== undefined ? { projectManagerUserId } : {}),
            ...(hopUserId !== undefined ? { hopUserId } : {}),
            updatedBy: updatedBy ?? null,
         },
      });
      if (departmentIds !== undefined) await syncProjectDepartments(tx, projectId, departmentIds, updatedBy ?? null);
      await syncLeadershipAllocations(tx, projectId, updatedBy ?? null, leadershipAllocationPercentages);
      if (developmentManagerUserId !== undefined && developmentManagerUserId !== previousDevelopmentManager) {
         await writeOperationalAudit(tx, {
            category: "ADMIN", actorId: updatedBy ?? null, action: "PROJECT_DEVELOPMENT_MANAGER_CHANGED", targetUserId: developmentManagerUserId ?? previousDevelopmentManager,
            details: JSON.stringify({ projectId, before: { developmentManagerUserId: previousDevelopmentManager }, after: { developmentManagerUserId } }),
         });
      }
      if (projectManagerUserId !== undefined && projectManagerUserId !== previousProjectManager) {
         await writeOperationalAudit(tx, {
            category: "ADMIN", actorId: updatedBy ?? null, action: "PROJECT_MANAGER_CHANGED", targetUserId: projectManagerUserId ?? previousProjectManager ?? undefined,
            details: JSON.stringify({ projectId, before: { projectManagerUserId: previousProjectManager }, after: { projectManagerUserId } }),
         });
      }
      if (hopUserId !== undefined && hopUserId !== previousHop) {
         await writeOperationalAudit(tx, {
            category: "ADMIN", actorId: updatedBy ?? null, action: "PMO_HOP_CHANGED", targetUserId: hopUserId ?? previousHop ?? undefined,
            details: JSON.stringify({ projectId, before: { hopUserId: previousHop }, after: { hopUserId } }),
         });
      }
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: updatedBy ?? null, action: "PROJECT_UPDATED", details: `Updated project #${projectId}.` });
      return project;
   }, { isolationLevel: "Serializable" });
}
