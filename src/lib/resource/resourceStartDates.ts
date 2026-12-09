import "server-only";
import { prisma } from "@/lib/prisma";
import { utcDayStart } from "@/lib/dates";
import { writeOperationalAudit } from "@/lib/auditLog";
import { ResourceCommandError } from "./resourceAssignments";
import { projectReleaseBoundary } from "./releaseDates";

/** Future bookings can be rescheduled without rewriting work that has already started. */
export async function changeFutureAssignmentStart(assignmentId: number, startDate: Date, actorId: number) {
   if (Number.isNaN(startDate.getTime())) throw new ResourceCommandError("Choose a valid start date.");
   return prisma.$transaction(async tx => {
      const current = await tx.projectResourceAssignment.findUnique({ where: { id: assignmentId }, include: { project: true } });
      const now = new Date();
      if (!current || ["CANCELLED", "RELEASED"].includes(current.status) || current.actualReleaseDate) throw new ResourceCommandError("This booking has ended or was cancelled.");
      if (current.startDate <= now) throw new ResourceCommandError("Only assignments with a future start date can be rescheduled.");
      if (startDate < utcDayStart(now)) throw new ResourceCommandError("Start date cannot be in the past.");
      if (["COMPLETED", "CANCELLED"].includes(current.project.status)) throw new ResourceCommandError("This project is no longer open for assignments.");
      if (current.project.startDate && startDate < utcDayStart(current.project.startDate)) throw new ResourceCommandError("Start date cannot be before the project start date.");
      const end = projectReleaseBoundary(current.plannedReleaseDate, current.project.expectedEndDate);
      if (end && startDate >= end) throw new ResourceCommandError("Start date must be before the release date and no later than the project end date.");
      const successors = await tx.projectResourceAssignment.count({ where: { predecessorAssignmentId: assignmentId, status: { not: "CANCELLED" } } });
      if (current.predecessorAssignmentId || successors) throw new ResourceCommandError("This booking is linked to a move or team lead change. Cancel and reschedule that change instead.");
      const status = current.status === "RELEASE_SCHEDULED" ? "RELEASE_SCHEDULED" : startDate > now ? "PLANNED" : "ACTIVE";
      const updated = await tx.projectResourceAssignment.updateMany({ where: { id: assignmentId, updatedAt: current.updatedAt, status: current.status, startDate: current.startDate }, data: { startDate, status } });
      if (updated.count !== 1) throw new ResourceCommandError("Assignment changed. Refresh the page and try again.");
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, targetUserId: current.userId, action: "RESOURCE_START_DATE_CHANGED", details: JSON.stringify({ assignmentId, projectId: current.projectId, before: current.startDate.toISOString(), after: startDate.toISOString() }) });
      return tx.projectResourceAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
   }, { isolationLevel: "Serializable" });
}
