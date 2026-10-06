import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import type { ProjectResourceAssignment } from "@/generated/prisma/client";
import { approvedAllocationMaximum } from "@/lib/allocationConfirmation";
import { assessIntervalCapacity } from "@/lib/resourceAllocationMath";
import { planRevision, RevisionPlanError } from "@/lib/resourceRevisionMath";
import {
   AllocationReconfirmationError,
   ResourceCommandError,
   assertProjectLeadershipReady,
   reconfirmationResult,
   requireApprovedCapacity,
   resolveProjectTeamLead,
   validateAssignmentCommand,
   type AssignmentConfirmationResult,
} from "@/lib/resourceAssignments";

/**
 * Assignment revisions: moving a resource to another project, or handing it to
 * another Team Lead inside the same project. Both are non-destructive — the
 * outgoing assignment is closed at the effective date (its Team Lead snapshot,
 * role and allocation stay exactly as they were) and a successor assignment
 * starts on that same instant, linked through predecessorAssignmentId.
 * Boundary rule (existing interval semantics): plannedReleaseDate is the first
 * instant NOT effective, so predecessor [start, E) and successor [E, ...) never overlap.
 * A partial move (entered share below the current one) also starts a "remainder" successor on the
 * old project for the share that is left, so the person keeps working there at the difference.
 */

export type RevisionMode = "MOVE" | "TEAM_LEAD_CHANGE";

export interface RevisionCommand {
   mode: RevisionMode;
   assignmentId: number;
   /** Target project. For TEAM_LEAD_CHANGE it must equal the source project. */
   targetProjectId: number;
   targetTeamLeadUserId: number;
   effectiveDate: Date;
   projectRole?: string | null;
   allocationPercentage?: number;
   /** Successor's own planned release. TEAM_LEAD_CHANGE inherits the outgoing one when omitted. */
   plannedReleaseDate?: Date | null;
   notes?: string | null;
   actorId: number;
   confirmed?: boolean;
   confirmationToken?: string;
   now?: Date;
}

export type RevisionResult = AssignmentConfirmationResult & { outgoing?: ProjectResourceAssignment; remainder?: ProjectResourceAssignment };

function iso(date: Date | null | undefined): string | null {
   return date ? date.toISOString() : null;
}

export async function reviseAssignment(command: RevisionCommand): Promise<RevisionResult> {
   const now = command.now ?? new Date();
   const current = await prisma.projectResourceAssignment.findUnique({ where: { id: command.assignmentId } });
   if (!current) throw new ResourceCommandError("Assignment not found.");

   const pending = await prisma.projectResourceAssignment.count({ where: { predecessorAssignmentId: current.id, status: { not: "CANCELLED" } } });
   if (pending > 0) {
      throw new ResourceCommandError("This assignment already has a scheduled move or Team Lead change; cancel it before scheduling another.");
   }
   if (command.mode === "MOVE" && command.targetProjectId === current.projectId) {
      throw new ResourceCommandError("Choose a different project to move to; use Change Team Lead to stay on this project.");
   }
   if (command.mode === "TEAM_LEAD_CHANGE" && command.targetProjectId !== current.projectId) {
      throw new ResourceCommandError("A Team Lead change stays inside the same project.");
   }
   if (command.mode === "TEAM_LEAD_CHANGE" && current.teamLeadUserId === command.targetTeamLeadUserId) {
      throw new ResourceCommandError("This resource already belongs to that Team Lead.");
   }

   let plan;
   try {
      plan = planRevision(current, command.effectiveDate, now);
   } catch (error) {
      if (error instanceof RevisionPlanError) throw new ResourceCommandError(error.message);
      throw error;
   }

   await assertProjectLeadershipReady(command.targetProjectId);
   const owner = await resolveProjectTeamLead(prisma, command.targetProjectId, { teamLeadUserId: command.targetTeamLeadUserId });

   const allocationPercentage = command.allocationPercentage ?? current.allocationPercentage;
   const projectRole = command.projectRole === undefined ? current.projectRole : command.projectRole;
   const successorPlannedRelease = command.plannedReleaseDate !== undefined
      ? command.plannedReleaseDate
      : command.mode === "TEAM_LEAD_CHANGE" ? plan.previousPlannedRelease : null;

   const remainderPercent = command.mode === "MOVE" ? Math.max(0, current.allocationPercentage - allocationPercentage) : 0;
   const keepsRemainder = remainderPercent > 0
      && (plan.previousPlannedRelease === null || plan.previousPlannedRelease.getTime() > plan.successorStart.getTime());

   await validateAssignmentCommand({
      projectId: command.targetProjectId,
      projectTeamId: owner.projectTeamId,
      userId: current.userId,
      allocationPercentage,
      startDate: plan.successorStart,
      plannedReleaseDate: successorPlannedRelease,
      status: plan.successorStatus,
   });

   const successorInterval = {
      allocationPercentage,
      startDate: plan.successorStart,
      plannedReleaseDate: successorPlannedRelease,
   };
   const outgoingAfter = (a: ProjectResourceAssignment) => ({ ...a, plannedReleaseDate: plan.closeAt, status: "RELEASE_SCHEDULED" as const });
   const capacityFor = async (db: { projectResourceAssignment: typeof prisma.projectResourceAssignment }) => {
      const all = await db.projectResourceAssignment.findMany({ where: { userId: current.userId } });
      const others = all.map((a) => (a.id === current.id ? outgoingAfter(a) : a));
      if (keepsRemainder) {
         others.push({
            ...current, id: -1, allocationPercentage: remainderPercent, startDate: plan.successorStart,
            plannedReleaseDate: plan.previousPlannedRelease, actualReleaseDate: null, status: plan.successorStatus,
         });
      }
      return assessIntervalCapacity(others, successorInterval);
   };

   const input = JSON.stringify({
      mode: command.mode, assignmentId: current.id, updatedAt: current.updatedAt.toISOString(),
      targetProjectId: command.targetProjectId, teamLeadUserId: owner.teamLeadUserId,
      projectRole, allocationPercentage, effectiveDate: iso(plan.successorStart),
      plannedReleaseDate: iso(successorPlannedRelease), notes: command.notes ?? null, remainderPercent: keepsRemainder ? remainderPercent : 0,
   });
   const approvedMaximum = command.confirmed
      ? approvedAllocationMaximum(command.confirmationToken, { kind: "MOVE", actorId: command.actorId, subjectId: current.id, input })
      : null;

   const precheck = await capacityFor(prisma);
   if (precheck.isOverallocated && (approvedMaximum === null || precheck.maximumResultingAllocation > approvedMaximum)) {
      return reconfirmationResult("MOVE", command.actorId, current.id, input, precheck, Boolean(command.confirmed));
   }

   let outcome: { outgoing: ProjectResourceAssignment; successor: ProjectResourceAssignment; remainder: ProjectResourceAssignment | null; maximum: number };
   try {
      outcome = await prisma.$transaction(async (tx) => {
         const latest = await tx.projectResourceAssignment.findUnique({ where: { id: current.id } });
         if (!latest || latest.status !== current.status || latest.updatedAt.getTime() !== current.updatedAt.getTime()) {
            throw new ResourceCommandError("Assignment changed while awaiting confirmation; review its current dates and try again.");
         }
         const capacity = await capacityFor(tx);
         requireApprovedCapacity(capacity, approvedMaximum ?? undefined);

         const closed = await tx.projectResourceAssignment.updateMany({
            where: { id: current.id, status: current.status, updatedAt: current.updatedAt },
            data: {
               plannedReleaseDate: plan.closeAt,
               status: "RELEASE_SCHEDULED",
               releaseScheduledByUserId: command.actorId,
               releaseReason: command.mode === "MOVE" ? `Moved to project #${command.targetProjectId}` : "Team Lead change",
            },
         });
         if (closed.count !== 1) throw new ResourceCommandError("Assignment changed while scheduling the change; retry with its current state.");

         const successor = await tx.projectResourceAssignment.create({
            data: {
               projectId: command.targetProjectId,
               projectTeamId: owner.projectTeamId,
               teamLeadUserId: owner.teamLeadUserId,
               predecessorAssignmentId: current.id,
               userId: current.userId,
               projectRole,
               allocationPercentage,
               startDate: plan.successorStart,
               plannedReleaseDate: successorPlannedRelease,
               status: plan.successorStatus,
               assignedByUserId: command.actorId,
               notes: command.notes ?? null,
            },
         });
         const remainder = keepsRemainder
            ? await tx.projectResourceAssignment.create({
               data: {
                  projectId: current.projectId,
                  projectTeamId: current.projectTeamId,
                  teamLeadUserId: current.teamLeadUserId,
                  predecessorAssignmentId: current.id,
                  userId: current.userId,
                  projectRole: current.projectRole,
                  allocationPercentage: remainderPercent,
                  startDate: plan.successorStart,
                  plannedReleaseDate: plan.previousPlannedRelease,
                  status: plan.successorStatus,
                  assignedByUserId: command.actorId,
                  notes: null,
               },
            })
            : null;
         await writeOperationalAudit(tx, {
            category: "ADMIN",
            actorId: command.actorId,
            action: command.mode === "MOVE" ? "RESOURCE_MOVED" : "RESOURCE_TEAM_LEAD_CHANGED",
            targetUserId: current.userId,
            details: JSON.stringify({
               operation: command.mode,
               effectiveDate: iso(plan.successorStart),
               before: {
                  assignmentId: current.id, projectId: current.projectId, teamLeadUserId: current.teamLeadUserId,
                  allocationPercentage: current.allocationPercentage, plannedReleaseDate: iso(current.plannedReleaseDate),
               },
               after: {
                  assignmentId: successor.id, projectId: command.targetProjectId, teamLeadUserId: owner.teamLeadUserId,
                  allocationPercentage, startDate: iso(plan.successorStart), plannedReleaseDate: iso(successorPlannedRelease),
                  outgoingPlannedReleaseDate: iso(plan.closeAt),
                  ...(remainder ? { remainderAssignmentId: remainder.id, remainderAllocationPercentage: remainder.allocationPercentage } : {}),
               },
               overallocatedTo: capacity.isOverallocated ? capacity.maximumResultingAllocation : undefined,
            }),
         });
         return { outgoing: { ...current, plannedReleaseDate: plan.closeAt, status: "RELEASE_SCHEDULED" }, successor, remainder, maximum: capacity.maximumResultingAllocation };
      }, { isolationLevel: "Serializable" });
   } catch (error) {
      if (error instanceof AllocationReconfirmationError) {
         return reconfirmationResult("MOVE", command.actorId, current.id, input, error.capacity, true);
      }
      throw error;
   }

   const [resource, targetProject, newLead, oldProject] = await Promise.all([
      prisma.user.findUnique({ where: { id: current.userId }, select: { email: true } }),
      prisma.project.findUnique({ where: { id: command.targetProjectId }, select: { name: true } }),
      prisma.user.findUnique({ where: { id: owner.teamLeadUserId as number }, select: { email: true, fullName: true } }),
      outcome.remainder ? prisma.project.findUnique({ where: { id: current.projectId }, select: { name: true } }) : Promise.resolve(null),
   ]);
   const when = plan.successorStart.toISOString().slice(0, 10);
   if (command.mode === "MOVE") {
      await notify("RESOURCE_MOVED", {
         userId: current.userId, to: resource?.email,
         subject: `You are moving to ${targetProject?.name ?? "another project"}`,
         text: `You are scheduled to move to ${targetProject?.name ?? "another project"} on ${when} at ${allocationPercentage}% allocation.${outcome.remainder ? ` You stay on ${oldProject?.name ?? "your current project"} at ${outcome.remainder.allocationPercentage}%.` : ""}`,
         link: "/resources/my-projects",
         idempotencyKey: `resource-revision:${outcome.successor.id}:resource`,
      });
   } else {
      await notify("RESOURCE_TEAM_LEAD_CHANGED", {
         userId: current.userId, to: resource?.email,
         subject: "Your Team Lead is changing",
         text: `From ${when} your Team Lead on ${targetProject?.name ?? "your project"} will be ${newLead?.fullName ?? "a new Team Lead"}.`,
         link: "/resources/my-projects",
         idempotencyKey: `resource-revision:${outcome.successor.id}:resource`,
      });
   }
   await notify(command.mode === "MOVE" ? "RESOURCE_MOVED" : "RESOURCE_TEAM_LEAD_CHANGED", {
      userId: owner.teamLeadUserId, to: newLead?.email,
      subject: "A resource joins your team",
      text: `A resource will join your team on ${targetProject?.name ?? "the project"} from ${when} at ${allocationPercentage}% allocation.`,
      link: "/team/360",
      idempotencyKey: `resource-revision:${outcome.successor.id}:teamlead`,
   });

   return { assignment: outcome.successor, outgoing: outcome.outgoing, ...(outcome.remainder ? { remainder: outcome.remainder } : {}), requiresConfirmation: false };
}

export function moveResource(command: Omit<RevisionCommand, "mode">): Promise<RevisionResult> {
   return reviseAssignment({ ...command, mode: "MOVE" });
}

export function changeAssignmentTeamLead(
   command: Omit<RevisionCommand, "mode" | "targetProjectId"> & { targetProjectId?: number },
): Promise<RevisionResult> {
   return prisma.projectResourceAssignment.findUnique({ where: { id: command.assignmentId }, select: { projectId: true } }).then((row) => {
      if (!row) throw new ResourceCommandError("Assignment not found.");
      return reviseAssignment({ ...command, targetProjectId: row.projectId, mode: "TEAM_LEAD_CHANGE" });
   });
}

/**
 * Undoes a scheduled move / Team Lead change that has not started yet: every live successor
 * (the new assignment and, for a partial move, the remainder on the old project) is cancelled
 * (history is kept, not deleted) and the outgoing assignment resumes its previous shape (a Team
 * Lead change or a partial move hands back the inherited planned release; a full move clears it).
 */
export async function cancelScheduledTransfer(assignmentId: number, actorId: number, now: Date = new Date()): Promise<ProjectResourceAssignment> {
   const outgoing = await prisma.projectResourceAssignment.findUnique({
      where: { id: assignmentId },
      include: { successorAssignments: { where: { status: { not: "CANCELLED" } }, orderBy: { id: "asc" } } },
   });
   if (!outgoing) throw new ResourceCommandError("Assignment not found.");
   const successors = outgoing.successorAssignments;
   if (successors.length === 0) throw new ResourceCommandError("This assignment has no scheduled move or Team Lead change to cancel.");
   if (successors.some((s) => s.status !== "PLANNED" || s.startDate.getTime() <= now.getTime())) {
      throw new ResourceCommandError("The change has already started and can no longer be cancelled.");
   }
   const staysOnProject = successors.find((s) => s.projectId === outgoing.projectId) ?? null;
   const restoredRelease = staysOnProject ? staysOnProject.plannedReleaseDate : null;
   return prisma.$transaction(async (tx) => {
      for (const successor of successors) {
         const cancelled = await tx.projectResourceAssignment.updateMany({
            where: { id: successor.id, status: "PLANNED", updatedAt: successor.updatedAt },
            data: { status: "CANCELLED" },
         });
         if (cancelled.count !== 1) throw new ResourceCommandError("The scheduled change was modified; reload and try again.");
      }
      const restored = await tx.projectResourceAssignment.update({
         where: { id: outgoing.id },
         data: {
            plannedReleaseDate: restoredRelease,
            status: restoredRelease ? "RELEASE_SCHEDULED" : "ACTIVE",
            releaseReason: null,
            releaseScheduledByUserId: restoredRelease ? outgoing.releaseScheduledByUserId : null,
         },
      });
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId, action: "RESOURCE_TRANSFER_CANCELLED", targetUserId: outgoing.userId,
         details: JSON.stringify({
            before: { assignmentId: outgoing.id, plannedReleaseDate: iso(outgoing.plannedReleaseDate), status: outgoing.status, successorAssignmentIds: successors.map((s) => s.id) },
            after: { assignmentId: outgoing.id, plannedReleaseDate: iso(restoredRelease), status: restored.status, successorStatus: "CANCELLED" },
         }),
      });
      return restored;
   }, { isolationLevel: "Serializable" });
}
