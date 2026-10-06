"use server";

import { revalidatePath } from "next/cache";
import { hasCapability, requireUser, type UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { ResourceCommandError, createAssignmentWithConfirmation } from "@/lib/resourceAssignments";
import { cancelScheduledTransfer, moveResource } from "@/lib/resourceTransfers";
import { cancelScheduledRelease, changeReleaseDate, scheduleRelease } from "@/lib/resourceReleases";
import { resultMessage, type BoardActionResult, type BoardChange } from "@/lib/allocationBoardView";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseDay(value: string): Date | null {
   if (!ISO_DAY.test(value)) return null;
   const date = new Date(`${value}T00:00:00Z`);
   return Number.isNaN(date.getTime()) ? null : date;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

async function guarded(command: () => Promise<BoardActionResult>): Promise<BoardActionResult> {
   try {
      return await command();
   } catch (error) {
      if (error instanceof ResourceCommandError) return { ok: false, error: error.message };
      throw error;
   }
}

async function inScope(actor: UserWithRole, userId: number): Promise<boolean> {
   return (await getResourceScope(actor)).includes(userId);
}

async function mayRelease(actor: UserWithRole, assignment: { teamLeadUserId: number | null }): Promise<boolean> {
   return hasCapability(actor, "canScheduleRelease") || hasCapability(actor, "canManageProjectTeams") || assignment.teamLeadUserId === actor.id;
}

export async function applyBoardChange(change: BoardChange): Promise<BoardActionResult> {
   const actor = await requireUser();
   return guarded(async () => {
      const date = parseDay(change.date);
      if (!date) return { ok: false, error: "Choose a date." };
      if (!Number.isInteger(change.userId) || !(await inScope(actor, change.userId))) return { ok: false, error: "You cannot change this person." };
      const person = await prisma.user.findUnique({ where: { id: change.userId }, select: { fullName: true } });
      if (!person) return { ok: false, error: "Person not found." };

      if (change.kind === "release") {
         if (!change.assignmentId) return { ok: false, error: "Nothing to release." };
         const assignment = await prisma.projectResourceAssignment.findUnique({
            where: { id: change.assignmentId },
            select: { id: true, userId: true, status: true, teamLeadUserId: true, project: { select: { name: true } } },
         });
         if (!assignment || assignment.userId !== change.userId) return { ok: false, error: "Assignment not found." };
         if (!(await mayRelease(actor, assignment))) return { ok: false, error: "You cannot release this person." };
         if (assignment.status === "RELEASE_SCHEDULED") {
            await changeReleaseDate(assignment.id, { plannedReleaseDate: date, changedByUserId: actor.id });
         } else {
            await scheduleRelease(assignment.id, { plannedReleaseDate: date, scheduledByUserId: actor.id });
         }
         revalidatePath("/resources");
         return {
            ok: true,
            message: resultMessage("release", person.fullName, assignment.project.name, change.date, todayIso()),
            undo: { assignmentId: assignment.id, kind: "release" },
         };
      }

      if (!change.targetProjectId || !change.teamLeadUserId) return { ok: false, error: "Choose a project and a Team Lead." };
      if (!Number.isFinite(change.percent) || change.percent < 1 || change.percent > 100) return { ok: false, error: "Time on the project must be between 1 and 100." };
      const target = await prisma.project.findUnique({ where: { id: change.targetProjectId }, select: { name: true } });
      if (!target) return { ok: false, error: "Project not found." };
      const confirmed = Boolean(change.confirmationToken);

      if (change.kind === "assign") {
         if (!hasCapability(actor, "canAssignResources")) return { ok: false, error: "You cannot assign people." };
         const future = date.getTime() > Date.now();
         const result = await createAssignmentWithConfirmation({
            projectId: change.targetProjectId,
            teamLeadUserId: change.teamLeadUserId,
            requireTeamLead: true,
            future,
            userId: change.userId,
            allocationPercentage: change.percent,
            startDate: date,
            assignedByUserId: actor.id,
            confirmed,
            confirmationToken: change.confirmationToken,
         });
         if (result.requiresConfirmation) {
            return { ok: false, needsConfirmation: true, token: result.confirmationToken ?? "", wouldBe: result.overallocation?.wouldBeTotal ?? 0 };
         }
         revalidatePath("/resources");
         revalidatePath(`/resources/${change.userId}`);
         return { ok: true, message: resultMessage("assign", person.fullName, target.name, change.date, todayIso()) };
      }

      if (!hasCapability(actor, "canAssignResources") || !hasCapability(actor, "canScheduleRelease")) {
         return { ok: false, error: "Moving a person needs both assign and release permissions." };
      }
      if (!change.assignmentId) return { ok: false, error: "Nothing to move." };
      const source = await prisma.projectResourceAssignment.findUnique({
         where: { id: change.assignmentId },
         select: { userId: true, allocationPercentage: true, project: { select: { name: true } } },
      });
      if (!source || source.userId !== change.userId) return { ok: false, error: "Assignment not found." };
      const result = await moveResource({
         assignmentId: change.assignmentId,
         targetProjectId: change.targetProjectId,
         targetTeamLeadUserId: change.teamLeadUserId,
         effectiveDate: date,
         allocationPercentage: change.percent,
         actorId: actor.id,
         confirmed,
         confirmationToken: change.confirmationToken,
      });
      if (result.requiresConfirmation) {
         return { ok: false, needsConfirmation: true, token: result.confirmationToken ?? "", wouldBe: result.overallocation?.wouldBeTotal ?? 0 };
      }
      revalidatePath("/resources");
      revalidatePath(`/resources/${change.userId}`);
      return {
         ok: true,
         message: resultMessage("move", person.fullName, target.name, change.date, todayIso(), { projectName: source.project.name, percent: result.remainder?.allocationPercentage ?? 0 }),
         ...(date.getTime() > Date.now() ? { undo: { assignmentId: change.assignmentId, kind: "transfer" as const } } : {}),
      };
   });
}

/** Keep the person where they are: cancel a scheduled move, or a scheduled release. */
export async function revertBoardChange(input: { assignmentId: number; kind: "transfer" | "release" }): Promise<BoardActionResult> {
   const actor = await requireUser();
   return guarded(async () => {
      const assignment = await prisma.projectResourceAssignment.findUnique({
         where: { id: input.assignmentId },
         select: { userId: true, teamLeadUserId: true, user: { select: { fullName: true } } },
      });
      if (!assignment || !(await inScope(actor, assignment.userId))) return { ok: false, error: "You cannot change this person." };
      if (input.kind === "transfer") {
         if (!hasCapability(actor, "canAssignResources") || !hasCapability(actor, "canScheduleRelease")) {
            return { ok: false, error: "Cancelling a move needs both assign and release permissions." };
         }
         await cancelScheduledTransfer(input.assignmentId, actor.id);
      } else {
         if (!(await mayRelease(actor, assignment))) return { ok: false, error: "You cannot change this person." };
         await cancelScheduledRelease(input.assignmentId, actor.id);
      }
      revalidatePath("/resources");
      revalidatePath(`/resources/${assignment.userId}`);
      return { ok: true, message: `${assignment.user.fullName.split(" ")[0]} stays where they are.` };
   });
}
