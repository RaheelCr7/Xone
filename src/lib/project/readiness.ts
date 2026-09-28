/**
 * F4 — Project Leadership Readiness (server). Read side composes the F1 effective-context contract;
 * the write side is a controlled, explicit Team Lead backfill for assignments that have no responsible Team Lead.
 * Nothing here selects a Team Lead on anyone's behalf.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { resolveEffectiveResourceContexts } from "@/lib/resource/effectiveContext";
import { resolveProjectTeamLead, ResourceCommandError } from "@/lib/resourceAssignments";
import {
   classifyAssignmentOwnership, evaluateOperationalReadiness,
   type AssignmentOwnershipIssue, type ProjectReadiness,
} from "@/lib/project/readinessCore";

export interface ReadinessAssignment {
   assignmentId: number;
   userId: number;
   fullName: string;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   isFuture: boolean;
   issue: AssignmentOwnershipIssue;
   currentTeamLead: string | null;
}

export interface ProjectReadinessRow extends ProjectReadiness {
   projectId: number;
   projectCode: string;
   name: string;
   status: string;
   developmentManager: { id: number; fullName: string } | null;
   teamLeads: { userId: number; fullName: string }[];
   problemAssignments: ReadinessAssignment[];
}

/** Readiness for every project (or one). Current and future assignments only; ended assignments are history. */
export async function getProjectReadiness(projectId?: number, now: Date = new Date()): Promise<ProjectReadinessRow[]> {
   const projects = await prisma.project.findMany({
      where: { ...(projectId ? { id: projectId } : {}), status: { notIn: ["COMPLETED", "CANCELLED"] } },
      select: {
         id: true, projectCode: true, name: true, status: true,
         developmentManager: { select: { id: true, fullName: true } },
         teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLead: { select: { id: true, fullName: true, isActive: true, isSuspended: true } } } },
         departments: {
            where: { active: true, department: { kind: "DEVELOPMENT" } },
            select: { department: { select: { hodId: true, hod: { select: { isActive: true, isSuspended: true } } } } },
         },
      },
      orderBy: { name: "asc" },
   });
   const ids = projects.map((project) => project.id);
   const assignments = ids.length === 0 ? [] : await prisma.projectResourceAssignment.findMany({
      where: { projectId: { in: ids }, status: { not: "CANCELLED" } },
      select: { id: true, projectId: true, userId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true, user: { select: { fullName: true, isActive: true } } },
   });
   const open = assignments.filter((row) => row.user.isActive && !row.actualReleaseDate && (!row.plannedReleaseDate || row.plannedReleaseDate.getTime() > now.getTime()) && row.status !== "RELEASED");
   const userIds = [...new Set(open.map((row) => row.userId))];
   // Batch contract: one call resolves the responsible Team Lead of every current/future assignment.
   const contexts = await resolveEffectiveResourceContexts(userIds, now);
   const ownershipByAssignment = new Map<number, { responsibleTeamLead: { userId: number; fullName: string; isActive: boolean; leadsProject: boolean } | null; isFuture: boolean }>();
   for (const context of contexts.values()) {
      for (const assignment of context.assignments) ownershipByAssignment.set(assignment.assignmentId, { responsibleTeamLead: assignment.responsibleTeamLead, isFuture: false });
      for (const assignment of context.futureAssignments) ownershipByAssignment.set(assignment.assignmentId, { responsibleTeamLead: assignment.responsibleTeamLead, isFuture: true });
   }

   return projects.map((project) => {
      const leads = new Map<number, string>();
      for (const team of project.teams) if (team.teamLead && team.teamLead.isActive && !team.teamLead.isSuspended) leads.set(team.teamLead.id, team.teamLead.fullName);
      const problems: ReadinessAssignment[] = [];
      for (const row of open.filter((item) => item.projectId === project.id)) {
         const ownership = ownershipByAssignment.get(row.id);
         if (!ownership) continue; // not effective and not future (e.g. ended between queries)
         const issue = classifyAssignmentOwnership({ responsibleTeamLead: ownership.responsibleTeamLead });
         if (!issue) continue;
         problems.push({
            assignmentId: row.id, userId: row.userId, fullName: row.user.fullName, allocationPercentage: row.allocationPercentage,
            startDate: row.startDate, plannedReleaseDate: row.plannedReleaseDate, isFuture: ownership.isFuture, issue,
            currentTeamLead: ownership.responsibleTeamLead?.fullName ?? null,
         });
      }
      // Any participating Development-kind Department with an active HOD is a valid fallback --
      // a project can only have one active DEVELOPMENT ProjectDepartment in practice, but this
      // stays a some() rather than assuming that to avoid a false negative if two ever exist.
      const hasDepartmentHodFallback = project.departments.some((row) => row.department.hodId != null && row.department.hod?.isActive && !row.department.hod.isSuspended);
      const readiness = evaluateOperationalReadiness({
         developmentManagerUserId: project.developmentManager?.id ?? null,
         activeTeamLeadIds: [...leads.keys()],
         assignmentIssues: problems.map((problem) => problem.issue),
         hasDepartmentHodFallback,
      });
      return {
         projectId: project.id, projectCode: project.projectCode, name: project.name, status: project.status,
         developmentManager: project.developmentManager,
         teamLeads: [...leads].map(([userId, fullName]) => ({ userId, fullName })),
         problemAssignments: problems, ...readiness,
      };
   });
}

// ─── Controlled backfill ───

export interface BackfillItem { assignmentId: number; teamLeadUserId: number }
export interface BackfillOutcome { assignmentId: number; ok: boolean; message: string }

const MAX_BATCH = 200;

/**
 * Authorization is the caller's job (see readinessAccess.ts): this module has no session/auth dependency so scripts can use it.
 * Explicitly sets the responsible Team Lead on assignments that have none.
 * - Admin picks the Team Lead per assignment; the Team Lead must currently lead an active team on the SAME project.
 * - Only assignments with NO responsible Team Lead are eligible (existing owners change through Change Team Lead, which keeps history).
 * - One transaction per assignment; a failure never blocks the others and is reported per item.
 * - The before/after state is audited inside the same transaction.
 */
export async function backfillAssignmentTeamLeadsAs(actorId: number, items: BackfillItem[]): Promise<BackfillOutcome[]> {
   if (items.length === 0) throw new ResourceCommandError("Select at least one assignment and choose a Team Lead.");
   if (items.length > MAX_BATCH) throw new ResourceCommandError(`Apply at most ${MAX_BATCH} assignments at a time.`);
   const seen = new Set<number>();
   const outcomes: BackfillOutcome[] = [];
   for (const item of items) {
      if (seen.has(item.assignmentId)) { outcomes.push({ assignmentId: item.assignmentId, ok: false, message: "Listed twice." }); continue; }
      seen.add(item.assignmentId);
      try {
         const message = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM ProjectResourceAssignment WHERE id = ${item.assignmentId} FOR UPDATE`;
            const assignment = await tx.projectResourceAssignment.findUnique({ where: { id: item.assignmentId }, include: { user: { select: { fullName: true } } } });
            if (!assignment) throw new ResourceCommandError("Assignment not found.");
            if (assignment.status === "CANCELLED" || assignment.status === "RELEASED" || assignment.actualReleaseDate) throw new ResourceCommandError("This assignment has ended; ownership of past work is kept as recorded.");
            if (assignment.teamLeadUserId != null) throw new ResourceCommandError("This assignment already has a responsible Team Lead. Use Change Team Lead to move ownership with history.");
            if (assignment.projectTeamId != null) {
               const team = await tx.projectTeam.findUnique({ where: { id: assignment.projectTeamId }, select: { teamLeadUserId: true } });
               if (team?.teamLeadUserId != null) throw new ResourceCommandError("This assignment already inherits a Team Lead from its project team.");
            }
            const owner = await resolveProjectTeamLead(tx, assignment.projectId, { teamLeadUserId: item.teamLeadUserId });
            const guarded = await tx.projectResourceAssignment.updateMany({
               where: { id: assignment.id, teamLeadUserId: null },
               data: { teamLeadUserId: owner.teamLeadUserId, projectTeamId: assignment.projectTeamId ?? owner.projectTeamId },
            });
            if (guarded.count !== 1) throw new ResourceCommandError("The assignment changed while you were working; refresh and try again.");
            await writeOperationalAudit(tx, {
               category: "ADMIN", actorId, action: "RESOURCE_TEAM_LEAD_BACKFILLED", targetUserId: assignment.userId,
               details: `Assignment #${assignment.id} (project id=${assignment.projectId}): responsible Team Lead set. ${JSON.stringify({
                  before: { teamLeadUserId: null, projectTeamId: assignment.projectTeamId },
                  after: { teamLeadUserId: owner.teamLeadUserId, projectTeamId: assignment.projectTeamId ?? owner.projectTeamId },
               })}`,
            });
            return `Responsible Team Lead set for ${assignment.user.fullName}.`;
         }, { isolationLevel: "Serializable" });
         outcomes.push({ assignmentId: item.assignmentId, ok: true, message });
      } catch (error) {
         if (error instanceof ResourceCommandError) outcomes.push({ assignmentId: item.assignmentId, ok: false, message: error.message });
         else if ((error as { code?: string })?.code === "P2034") outcomes.push({ assignmentId: item.assignmentId, ok: false, message: "The assignment changed while you were working; refresh and try again." });
         else throw error;
      }
   }
   return outcomes;
}
