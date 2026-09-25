/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { ResourceCommandError, createAssignment, getIntervalCapacityForUser, validateAssignmentCommand } from "@/lib/resourceAssignments";
import { assessIntervalCapacity } from "@/lib/resourceAllocationMath";

export interface BulkAssignmentResult {
   success: number;
   failed: number;
   overallocated: { username: string; wouldBeTotal: number }[];
   errors: string[];
}

export async function bulkAssign(params: {
   userIds: number[];
   projectId: number;
   projectTeamId?: number | null;
   projectRole?: string;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate?: Date | null;
   assignedByUserId: number;
}): Promise<BulkAssignmentResult> {
   const result: BulkAssignmentResult = { success: 0, failed: 0, overallocated: [], errors: [] };

   for (const userId of params.userIds) {
      try {
         const capacity = await getIntervalCapacityForUser(userId, {
            allocationPercentage: params.allocationPercentage,
            startDate: params.startDate,
            plannedReleaseDate: params.plannedReleaseDate,
         });

         if (capacity.isOverallocated) {
            const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
            result.overallocated.push({ username: user?.username || `user-${userId}`, wouldBeTotal: capacity.maximumResultingAllocation });
            throw new ResourceCommandError(`Overallocation requires explicit confirmation (${capacity.maximumResultingAllocation}%).`);
         }

         await createAssignment({
            projectId: params.projectId,
            projectTeamId: params.projectTeamId,
            userId,
            projectRole: params.projectRole,
            allocationPercentage: params.allocationPercentage,
            startDate: params.startDate,
            plannedReleaseDate: params.plannedReleaseDate,
            assignedByUserId: params.assignedByUserId,
         });
         result.success++;
      } catch (e: any) {
         result.failed++;
         result.errors.push(`User ${userId}: ${e.message}`);
      }
   }

   return result;
}

export async function bulkRelease(params: {
   assignmentIds: number[];
   plannedReleaseDate: Date;
   releaseReason?: string;
   scheduledByUserId: number;
}): Promise<{ updated: number }> {
   if (Number.isNaN(params.plannedReleaseDate.getTime())) throw new ResourceCommandError("Release date is invalid.");
   const ids = [...new Set(params.assignmentIds)];
   const updated = await prisma.$transaction(async (tx) => {
      const assignments = await tx.projectResourceAssignment.findMany({ where: { id: { in: ids } } });
      if (assignments.length !== ids.length || assignments.some((assignment) =>
         !["ACTIVE", "RELEASE_SCHEDULED"].includes(assignment.status)
         || params.plannedReleaseDate <= assignment.startDate
         || (assignment.actualReleaseDate && params.plannedReleaseDate > assignment.actualReleaseDate)
      )) throw new ResourceCommandError("One or more assignments cannot be scheduled for that release date.");
      const change = await tx.projectResourceAssignment.updateMany({
         where: { id: { in: ids }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] } },
         data: {
            plannedReleaseDate: params.plannedReleaseDate,
            releaseReason: params.releaseReason ?? null,
            status: "RELEASE_SCHEDULED",
            releaseScheduledByUserId: params.scheduledByUserId,
         },
      });
      if (change.count !== ids.length) throw new ResourceCommandError("A release assignment changed while scheduling.");
      if (change.count > 0) await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: params.scheduledByUserId, action: "BULK_RELEASE_SCHEDULED",
         details: `Bulk release scheduled for ${change.count} assignments on ${params.plannedReleaseDate.toISOString().slice(0, 10)}.`,
      });
      return change.count;
   });

   return { updated };
}

export async function bulkTransfer(params: {
   assignmentIds: number[];
   targetProjectId: number;
   targetTeamId?: number | null;
   targetAllocation?: number;
   targetStartDate: Date;
   transferredByUserId: number;
}): Promise<{ transferred: number; failed: { assignmentId: number; reason: string }[] }> {
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: { id: { in: params.assignmentIds } },
   });

   const failed: { assignmentId: number; reason: string }[] = [];
   for (const a of assignments) {
      const allocationPercentage = params.targetAllocation ?? a.allocationPercentage;
      try {
         await validateAssignmentCommand({
            projectId: params.targetProjectId,
            projectTeamId: params.targetTeamId ?? null,
            userId: a.userId,
            allocationPercentage,
            startDate: params.targetStartDate,
            status: params.targetStartDate > new Date() ? "PLANNED" : "ACTIVE",
         });
         // Intentional atomic-per-resource batch semantics: a failed target
         // leaves that source untouched and is returned to the caller.
         await prisma.$transaction(async (tx) => {
            const source = await tx.projectResourceAssignment.findUnique({ where: { id: a.id } });
            if (!source) throw new ResourceCommandError("Source assignment no longer exists.");
            if (source.status !== "ACTIVE" && source.status !== "RELEASE_SCHEDULED") throw new ResourceCommandError("Source assignment is no longer transferable.");
            if (params.targetStartDate <= source.startDate) throw new ResourceCommandError("Transfer must start after the source assignment began.");
            if (source.plannedReleaseDate && source.plannedReleaseDate < params.targetStartDate) throw new ResourceCommandError("Source ends before the target assignment starts.");
            const concurrent = await tx.projectResourceAssignment.findMany({ where: { userId: source.userId } });
            const afterSourceRelease = concurrent.map((assignment) => assignment.id === source.id
               ? { ...assignment, plannedReleaseDate: params.targetStartDate, status: "RELEASE_SCHEDULED" }
               : assignment);
            const capacity = assessIntervalCapacity(afterSourceRelease, {
               allocationPercentage,
               startDate: params.targetStartDate,
            });
            if (capacity.isOverallocated) throw new ResourceCommandError(`Transfer would reach ${capacity.maximumResultingAllocation}% allocation.`);
            const targetTeam = params.targetTeamId != null
               ? await tx.projectTeam.findUnique({ where: { id: params.targetTeamId }, select: { teamLeadUserId: true } })
               : null;
            await tx.projectResourceAssignment.create({
               data: {
                  projectId: params.targetProjectId,
                  projectTeamId: params.targetTeamId ?? null,
                  teamLeadUserId: targetTeam?.teamLeadUserId ?? null,
                  predecessorAssignmentId: source.id,
                  userId: source.userId,
                  projectRole: source.projectRole,
                  allocationPercentage,
                  startDate: params.targetStartDate,
                  plannedReleaseDate: null,
                  status: params.targetStartDate > new Date() ? "PLANNED" : "ACTIVE",
                  assignedByUserId: params.transferredByUserId,
               },
            });
            // A future transfer schedules the old assignment to end at the
            // target start; it never releases the source early.
            await tx.projectResourceAssignment.update({
               where: { id: source.id },
               data: { status: "RELEASE_SCHEDULED", plannedReleaseDate: params.targetStartDate, releaseScheduledByUserId: params.transferredByUserId },
            });
            await writeOperationalAudit(tx, { category: "ADMIN", actorId: params.transferredByUserId, action: "BULK_TRANSFER", targetUserId: source.userId, details: `Transferred assignment #${source.id} to project #${params.targetProjectId}.` });
         }, { isolationLevel: "Serializable" });
      } catch (error) {
         failed.push({ assignmentId: a.id, reason: error instanceof Error ? error.message : "Transfer failed" });
      }
   }

   return { transferred: assignments.length - failed.length, failed };
}
