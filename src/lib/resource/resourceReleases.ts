import "server-only";
import { detachProjectLeader } from "@/lib/project/leadershipRelease";
import { isReleaseAfterProjectEnd } from "./releaseDates";
import { userRef } from "@/lib/selects";
import { localDayStart } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import type { ProjectResourceAssignment } from "@/generated/prisma/client";
import { ResourceCommandError, validateAssignmentCommand } from "@/lib/resourceAssignments";


/** End current work immediately, or cancel an unstarted booking. Assignment history is retained. */
export async function removeProjectMember(assignmentId: number, actorId: number): Promise<ProjectResourceAssignment> {
   return prisma.$transaction(async (tx) => {
      const current = await tx.projectResourceAssignment.findUnique({ where: { id: assignmentId } });
      if (!current || ["CANCELLED", "RELEASED"].includes(current.status)) throw new ResourceCommandError("This assignment has already ended. Refresh the page.");
      const now = new Date();
      const future = current.startDate > now;
      if (current.actualReleaseDate && current.actualReleaseDate <= now) throw new ResourceCommandError("This assignment has already ended.");
      const successors = await tx.projectResourceAssignment.count({ where: { predecessorAssignmentId: assignmentId, status: { not: "CANCELLED" } } });
      if (successors > 0 || (future && current.predecessorAssignmentId != null)) throw new ResourceCommandError("A move or Team Lead change is scheduled. Use Cancel move first, then remove this assignment.");
      const status = future ? "CANCELLED" : "RELEASED";
      const changed = await tx.projectResourceAssignment.updateMany({ where: { id: assignmentId, status: current.status, updatedAt: current.updatedAt }, data: {
         status, ...(future ? {} : { actualReleaseDate: now }), releaseReason: "Removed from project", releaseScheduledByUserId: actorId,
      } });
      if (changed.count !== 1) throw new ResourceCommandError("Assignment changed. Refresh the page and try again.");
      if (current.isLeadershipBooking) await detachProjectLeader(tx, current.projectId, current.userId, now, actorId);
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, targetUserId: current.userId, action: future ? "RESOURCE_BOOKING_CANCELLED" : "RESOURCE_REMOVED_FROM_PROJECT", details: JSON.stringify({ assignmentId, projectId: current.projectId, before: { status: current.status }, after: { status, actualReleaseDate: future ? null : now.toISOString() } }) });
      return tx.projectResourceAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
   }, { isolationLevel: "Serializable" });
}

async function assertReleaseExtensionCapacity(): Promise<void> {
   // Shares automatically rebalance at the release boundary.
}

/** A release created by a move / Team Lead change belongs to that transfer; it must be undone as a transfer. */
async function assertNoLiveSuccessor(assignmentId: number): Promise<void> {
   const successors = await prisma.projectResourceAssignment.count({ where: { predecessorAssignmentId: assignmentId, status: { not: "CANCELLED" } } });
   if (successors > 0) {
      throw new ResourceCommandError("This assignment ends because of a scheduled move or Team Lead change. Cancel that change instead of editing the release.");
   }
}

export async function scheduleRelease(assignmentId: number, data: {
   plannedReleaseDate: Date;
   releaseReason?: string | null;
   notes?: string | null;
   scheduledByUserId: number;
}): Promise<ProjectResourceAssignment> {
   const current = await prisma.projectResourceAssignment.findUnique({ where: { id: assignmentId } });
   if (!current) throw new ResourceCommandError("Assignment not found.");
   await validateAssignmentCommand({
      projectId: current.projectId,
      projectTeamId: current.projectTeamId,
      userId: current.userId,
      allocationPercentage: current.allocationPercentage,
      startDate: current.startDate,
      plannedReleaseDate: data.plannedReleaseDate,
      actualReleaseDate: current.actualReleaseDate,
      status: "RELEASE_SCHEDULED",
      existingStatus: current.status,
   });
   const updated = await prisma.$transaction(async (tx) => {
      await assertReleaseExtensionCapacity();
      const changed = await tx.projectResourceAssignment.updateMany({
      where: { id: assignmentId, status: current.status, updatedAt: current.updatedAt, plannedReleaseDate: current.plannedReleaseDate },
      data: {
         plannedReleaseDate: data.plannedReleaseDate,
         releaseReason: data.releaseReason ?? null,
         notes: data.notes ?? null,
         status: "RELEASE_SCHEDULED",
         releaseScheduledByUserId: data.scheduledByUserId,
      },
      });
      if (changed.count !== 1) throw new ResourceCommandError("Assignment changed while scheduling release; retry with its current state.");
      const assignment = await tx.projectResourceAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      include: {
         user: { select: { id: true, fullName: true, email: true } },
         project: { select: { id: true, name: true } },
      },
      });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.scheduledByUserId,
      action: "RESOURCE_RELEASE_SCHEDULED",
      targetUserId: assignment.userId,
      details: `Release scheduled for ${data.plannedReleaseDate.toISOString().slice(0, 10)} on project "${assignment.project?.name ?? ""}". Reason: ${data.releaseReason ?? "none"}.`,
      });
      return assignment;
   }, { isolationLevel: "Serializable" });

   await notify("RESOURCE_RELEASE_SCHEDULED", {
         userId: updated.userId,
         to: updated.user.email,
         subject: `Your assignment to ${updated.project?.name ?? "a project"} is scheduled to end`,
         text: `Your assignment to ${updated.project?.name ?? "a project"} is scheduled to end on ${data.plannedReleaseDate.toISOString().slice(0, 10)}.`,
         link: "/resources/my-projects",
      });

   return updated;
}

export async function cancelScheduledRelease(assignmentId: number, cancelledByUserId: number): Promise<ProjectResourceAssignment> {
   const current = await prisma.projectResourceAssignment.findUnique({ where: { id: assignmentId } });
   if (!current) throw new ResourceCommandError("Assignment not found.");
   await assertNoLiveSuccessor(assignmentId);
   await validateAssignmentCommand({
      projectId: current.projectId,
      projectTeamId: current.projectTeamId,
      userId: current.userId,
      allocationPercentage: current.allocationPercentage,
      startDate: current.startDate,
      plannedReleaseDate: null,
      actualReleaseDate: null,
      status: "ACTIVE",
      existingStatus: current.status,
   });
   const updated = await prisma.$transaction(async (tx) => {
      await assertReleaseExtensionCapacity();
      const changed = await tx.projectResourceAssignment.updateMany({
      where: { id: assignmentId, status: current.status, updatedAt: current.updatedAt, plannedReleaseDate: current.plannedReleaseDate },
      data: {
         plannedReleaseDate: null,
         releaseReason: null,
         status: "ACTIVE",
         releaseScheduledByUserId: null,
      },
      });
      if (changed.count !== 1) throw new ResourceCommandError("Assignment changed while cancelling release; retry with its current state.");
      const assignment = await tx.projectResourceAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      include: {
         user: { select: userRef },
         project: { select: { id: true, name: true } },
      },
      });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: cancelledByUserId,
      action: "RESOURCE_RELEASE_CANCELLED",
      targetUserId: assignment.userId,
      details: `Scheduled release cancelled for project "${assignment.project?.name ?? ""}".`,
      });
      return assignment;
   }, { isolationLevel: "Serializable" });

   return updated;
}

export async function changeReleaseDate(assignmentId: number, data: {
   plannedReleaseDate: Date;
   releaseReason?: string | null;
   changedByUserId: number;
}): Promise<ProjectResourceAssignment> {
   const current = await prisma.projectResourceAssignment.findUnique({ where: { id: assignmentId } });
   if (!current) throw new ResourceCommandError("Assignment not found.");
   await assertNoLiveSuccessor(assignmentId);
   await validateAssignmentCommand({
      projectId: current.projectId,
      projectTeamId: current.projectTeamId,
      userId: current.userId,
      allocationPercentage: current.allocationPercentage,
      startDate: current.startDate,
      plannedReleaseDate: data.plannedReleaseDate,
      actualReleaseDate: current.actualReleaseDate,
      status: "RELEASE_SCHEDULED",
      existingStatus: current.status,
   });
   const updated = await prisma.$transaction(async (tx) => {
      await assertReleaseExtensionCapacity();
      const changed = await tx.projectResourceAssignment.updateMany({
      where: { id: assignmentId, status: current.status, updatedAt: current.updatedAt, plannedReleaseDate: current.plannedReleaseDate },
      data: {
         plannedReleaseDate: data.plannedReleaseDate,
         releaseReason: data.releaseReason ?? null,
         releaseScheduledByUserId: data.changedByUserId,
      },
      });
      if (changed.count !== 1) throw new ResourceCommandError("Assignment changed while moving its release date; retry with its current state.");
      const assignment = await tx.projectResourceAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      include: {
         user: { select: { id: true, fullName: true, email: true } },
         project: { select: { id: true, name: true } },
      },
      });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.changedByUserId,
      action: "RESOURCE_RELEASE_CHANGED",
      targetUserId: assignment.userId,
      details: `Release date changed to ${data.plannedReleaseDate.toISOString().slice(0, 10)} for project "${assignment.project?.name ?? ""}".`,
      });
      return assignment;
   }, { isolationLevel: "Serializable" });

   await notify("RESOURCE_RELEASE_CHANGED", {
         userId: updated.userId,
         to: updated.user.email,
         subject: `Release date updated for ${updated.project?.name ?? "your project"}`,
         text: `Your release date for ${updated.project?.name ?? "your project"} has been updated to ${data.plannedReleaseDate.toISOString().slice(0, 10)}.`,
         link: "/resources/my-projects",
      });

   return updated;
}

export async function bulkScheduleRelease(teamId: number, data: {
   plannedReleaseDate: Date;
   releaseReason?: string | null;
   notes?: string | null;
   scheduledByUserId: number;
}): Promise<{ count: number; assignmentIds: number[] }> {
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: {
         projectTeamId: teamId,
         status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] },
      },
      select: { id: true, userId: true },
   });

   const assignmentIds = assignments.map((a) => a.id);

   await prisma.$transaction(async (tx) => {
      const latest = await tx.projectResourceAssignment.findMany({ where: { id: { in: assignmentIds } } });
      const team = await tx.projectTeam.findUniqueOrThrow({ where: { id: teamId }, select: { project: { select: { expectedEndDate: true } } } });
      if (isReleaseAfterProjectEnd(data.plannedReleaseDate, team.project.expectedEndDate)) throw new ResourceCommandError("Release date cannot be later than the project end date.");
      if (latest.length !== assignmentIds.length) throw new ResourceCommandError("Assignments changed; reload and try again.");
      for (const row of latest) {
         if (Number.isNaN(data.plannedReleaseDate.getTime()) || data.plannedReleaseDate <= row.startDate) throw new ResourceCommandError("Release must be after every assignment start date.");
      }
      await tx.projectResourceAssignment.updateMany({
      where: { id: { in: assignmentIds } },
      data: {
         plannedReleaseDate: data.plannedReleaseDate,
         releaseReason: data.releaseReason ?? null,
         notes: data.notes ?? null,
         status: "RELEASE_SCHEDULED",
         releaseScheduledByUserId: data.scheduledByUserId,
      },
      });
      // Equal shares adjust automatically after each release.
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.scheduledByUserId,
      action: "RESOURCE_BULK_RELEASE_SCHEDULED",
      details: `Bulk release scheduled for team ${teamId}: ${assignmentIds.length} assignments, release date ${data.plannedReleaseDate.toISOString().slice(0, 10)}.`,
      });
   }, { isolationLevel: "Serializable" });

   return { count: assignmentIds.length, assignmentIds };
}

/**
 * PLANNED -> ACTIVE once the start date is reached. Effectiveness is already derived
 * from dates (a future assignment never counts before its start); this only keeps the
 * stored lifecycle label in step. Idempotent.
 */
export async function activateDueAssignments(now: Date = new Date()): Promise<number> {
   const result = await prisma.projectResourceAssignment.updateMany({
      where: { status: "PLANNED", startDate: { lte: now } },
      data: { status: "ACTIVE" },
   });
   return result.count;
}

export async function getUpcomingReleases(daysAhead: number = 30) {
   const cutoff = new Date();
   cutoff.setDate(cutoff.getDate() + daysAhead);

   const today = localDayStart();

   return prisma.projectResourceAssignment.findMany({
      where: {
         status: "RELEASE_SCHEDULED",
         plannedReleaseDate: {
            gte: today,
            lte: cutoff,
         },
      },
      include: {
         user: { select: { id: true, fullName: true, role: { select: { name: true } } } },
         project: { select: { id: true, name: true, projectCode: true } },
         projectTeam: { select: { id: true, name: true } },
         teamLead: { select: userRef },
         // A successor means the resource continues (move / Team Lead change), not a release to bench.
         successorAssignments: { where: { status: { not: "CANCELLED" } }, orderBy: { id: "asc" }, select: { startDate: true, allocationPercentage: true, project: { select: { id: true, name: true } } } },
      },
      orderBy: { plannedReleaseDate: "asc" },
   });
}

export async function processDueReleases(assignmentIds?: number[]): Promise<number> {
   const today = assignmentIds ? new Date() : localDayStart();

   const due = await prisma.projectResourceAssignment.findMany({
      where: {
         ...(assignmentIds ? { id: { in: assignmentIds } } : {}),
         status: "RELEASE_SCHEDULED",
         plannedReleaseDate: { lte: today },
      },
      include: {
         user: { select: { email: true } },
         project: { select: { name: true } },
      },
   });

   if (due.length === 0) return 0;

   const releasedIds = await prisma.$transaction(async (tx) => {
      let released = 0;
      const ids: number[] = [];
      for (const assignment of due) {
         const result = await tx.projectResourceAssignment.updateMany({
            where: {
               id: assignment.id,
               status: "RELEASE_SCHEDULED",
               updatedAt: assignment.updatedAt,
               plannedReleaseDate: assignment.plannedReleaseDate,
            },
            data: { status: "RELEASED", actualReleaseDate: assignment.plannedReleaseDate ?? today },
         });
         if (result.count === 0) continue;
         if (assignment.isLeadershipBooking) await detachProjectLeader(tx, assignment.projectId, assignment.userId, assignment.plannedReleaseDate ?? today, assignment.releaseScheduledByUserId);
         released++;
         ids.push(assignment.id);
         await writeOperationalAudit(tx, {
            category: "USER", actorId: null, action: "RESOURCE_RELEASED", targetUserId: assignment.userId,
            details: `Assignment ${assignment.id} automatically released (planned release date reached).`,
         });
      }
      return { released, ids };
   });
   const releasedSet = new Set(releasedIds.ids);
   for (const assignment of due) {
      if (!releasedSet.has(assignment.id)) continue;
      await notify("RESOURCE_RELEASED", {
         userId: assignment.userId,
         to: assignment.user.email,
         subject: `Assignment to ${assignment.project.name} completed`,
         text: `Your assignment to ${assignment.project.name} has ended.`,
         link: `/resources/${assignment.userId}`,
         idempotencyKey: `resource-release:${assignment.id}`,
      });
   }
   return releasedIds.released;
}
