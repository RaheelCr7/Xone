import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import type { Prisma, ProjectTeam } from "@/generated/prisma/client";
import {
   LeadershipRuleError,
   assertCanAddTeamLead,
   assertCanRemoveTeamLead,
} from "@/lib/projectLeadershipRules";

export type { ProjectTeam };
export { LeadershipRuleError };

export async function getTeamsByProject(projectId: number): Promise<ProjectTeam[]> {
   return prisma.projectTeam.findMany({
      where: { projectId, active: true },
      include: {
         teamLead: { select: { id: true, fullName: true } },
         _count: { select: { assignments: true } },
      },
      orderBy: { name: "asc" },
   });
}

export async function getTeamById(teamId: number) {
   return prisma.projectTeam.findUnique({
      where: { id: teamId },
      include: {
         teamLead: { select: { id: true, fullName: true } },
         project: { select: { id: true, name: true, projectCode: true } },
         assignments: {
            where: { status: { not: "CANCELLED" } },
            include: { user: { select: { id: true, fullName: true } } },
         },
      },
   });
}

/** Serializes leadership mutations per project so the 1..5 Team Lead rule cannot race. */
async function lockProject(tx: Prisma.TransactionClient, projectId: number): Promise<{ status: string }> {
   await tx.$queryRaw`SELECT id FROM Project WHERE id = ${projectId} FOR UPDATE`;
   const project = await tx.project.findUnique({ where: { id: projectId }, select: { status: true } });
   if (!project) throw new LeadershipRuleError("Project not found.");
   return project;
}

async function activeLeadIds(tx: Prisma.TransactionClient, projectId: number, excludeTeamId?: number): Promise<number[]> {
   const teams = await tx.projectTeam.findMany({
      where: { projectId, active: true, teamLeadUserId: { not: null }, ...(excludeTeamId ? { id: { not: excludeTeamId } } : {}) },
      select: { teamLeadUserId: true },
   });
   return [...new Set(teams.map((team) => team.teamLeadUserId).filter((id): id is number => id !== null))];
}

async function assertEligibleLead(tx: Prisma.TransactionClient, userId: number): Promise<{ fullName: string }> {
   const user = await tx.user.findUnique({ where: { id: userId }, select: { fullName: true, isActive: true, isSuspended: true } });
   if (!user || !user.isActive || user.isSuspended) throw new LeadershipRuleError("A Team Lead must be an active user.");
   return { fullName: user.fullName };
}

/** Assignments that still bind a lead: not cancelled/released and not yet past their release. */
export async function countOpenAssignmentsForTeam(tx: Prisma.TransactionClient, teamId: number, now: Date): Promise<number> {
   return tx.projectResourceAssignment.count({
      where: {
         projectTeamId: teamId,
         status: { in: ["PLANNED", "ACTIVE", "RELEASE_SCHEDULED"] },
         actualReleaseDate: null,
         OR: [{ plannedReleaseDate: null }, { plannedReleaseDate: { gt: now } }],
      },
   });
}

/** Adds a Team Lead slot inside an existing transaction (enforces the 1..5 rule and eligibility). */
export async function addTeamLeadInTransaction(tx: Prisma.TransactionClient, data: {
   projectId: number;
   name?: string;
   teamLeadUserId: number;
   description?: string | null;
   actorId?: number | null;
}): Promise<ProjectTeam> {
   await lockProject(tx, data.projectId);
   const lead = await assertEligibleLead(tx, data.teamLeadUserId);
   const current = await activeLeadIds(tx, data.projectId);
   assertCanAddTeamLead(current, data.teamLeadUserId);

   // Re-use an inactive team of the same lead instead of creating a duplicate lead slot.
   const dormant = await tx.projectTeam.findFirst({ where: { projectId: data.projectId, teamLeadUserId: data.teamLeadUserId, active: false } });
   const team = dormant
      ? await tx.projectTeam.update({ where: { id: dormant.id }, data: { active: true, name: data.name || dormant.name, description: data.description ?? dormant.description } })
      : await tx.projectTeam.create({ data: {
         projectId: data.projectId,
         name: data.name || `${lead.fullName}'s team`,
         teamLeadUserId: data.teamLeadUserId,
         description: data.description ?? null,
         active: true,
      } });
   await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: data.actorId ?? null, action: "PROJECT_TEAM_LEAD_ADDED", targetUserId: data.teamLeadUserId,
      details: JSON.stringify({ projectId: data.projectId, teamId: team.id, before: { teamLeadIds: current }, after: { teamLeadIds: [...current, data.teamLeadUserId] } }),
   });
   return team;
}

export async function createTeam(data: {
   projectId: number;
   name: string;
   teamLeadUserId?: number | null;
   description?: string | null;
   actorId?: number | null;
}): Promise<ProjectTeam> {
   if (data.teamLeadUserId == null) throw new LeadershipRuleError("A Team Lead is required for a project team.");
   const leadUserId = data.teamLeadUserId;
   return prisma.$transaction((tx) => addTeamLeadInTransaction(tx, { ...data, teamLeadUserId: leadUserId }), { isolationLevel: "Serializable" });
}

export async function updateTeam(
   teamId: number,
   data: Partial<{
      name: string;
      teamLeadUserId: number | null;
      description: string | null;
      active: boolean;
   }>,
   actorId: number | null = null,
   now: Date = new Date(),
): Promise<ProjectTeam> {
   return prisma.$transaction(async (tx) => {
      const existing = await tx.projectTeam.findUnique({ where: { id: teamId } });
      if (!existing) throw new LeadershipRuleError("Project team not found.");
      const project = await lockProject(tx, existing.projectId);
      const others = await activeLeadIds(tx, existing.projectId, teamId);

      const changesLead = data.teamLeadUserId !== undefined && data.teamLeadUserId !== existing.teamLeadUserId;
      const deactivating = data.active === false && existing.active;
      const activating = data.active === true && !existing.active;

      if (changesLead || deactivating) {
         const open = await countOpenAssignmentsForTeam(tx, teamId, now);
         if (open > 0) {
            throw new LeadershipRuleError(
               `This Team Lead still owns ${open} open assignment(s). Hand those resources to another Team Lead (effective date) before changing or removing the lead.`,
            );
         }
      }
      if (deactivating && existing.teamLeadUserId != null) {
         assertCanRemoveTeamLead([...others, existing.teamLeadUserId], existing.teamLeadUserId, project.status === "ACTIVE");
      }
      const finalLead = data.teamLeadUserId === undefined ? existing.teamLeadUserId : data.teamLeadUserId;
      const finalActive = data.active === undefined ? existing.active : data.active;
      if (finalActive && finalLead == null) throw new LeadershipRuleError("An active project team needs a Team Lead.");
      if (finalActive && finalLead != null && (changesLead || activating)) {
         await assertEligibleLead(tx, finalLead);
         assertCanAddTeamLead(others, finalLead);
      }

      const team = await tx.projectTeam.update({ where: { id: teamId }, data });
      const action = deactivating ? "PROJECT_TEAM_LEAD_REMOVED" : changesLead ? "PROJECT_TEAM_LEAD_CHANGED" : "PROJECT_TEAM_UPDATED";
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId, action, targetUserId: finalLead ?? existing.teamLeadUserId,
         details: JSON.stringify({
            projectId: existing.projectId, teamId,
            before: { teamLeadUserId: existing.teamLeadUserId, active: existing.active, name: existing.name },
            after: { teamLeadUserId: team.teamLeadUserId, active: team.active, name: team.name },
         }),
      });
      return team;
   }, { isolationLevel: "Serializable" });
}

export async function isUserTeamLead(userId: number, teamId: number): Promise<boolean> {
   const team = await prisma.projectTeam.findUnique({
      where: { id: teamId },
      select: { teamLeadUserId: true },
   });
   return team?.teamLeadUserId === userId;
}

export async function getTeamsLedByUser(userId: number): Promise<ProjectTeam[]> {
   return prisma.projectTeam.findMany({
      where: { teamLeadUserId: userId, active: true },
      include: { project: { select: { id: true, name: true } } },
   });
}
