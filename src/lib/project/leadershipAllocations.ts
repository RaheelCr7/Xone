import "server-only";
import { detachProjectLeader } from "./leadershipRelease";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { LeadershipRuleError } from "@/lib/projectLeadershipRules";
import { projectLeadershipRelations, PROJECT_RELATION_LABEL } from "@/lib/projectMembershipCore";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { writeOperationalAudit } from "@/lib/auditLog";

export function leadershipPercentage(_value: unknown): number {
   void _value;
   return 100; // Legacy forms/API callers cannot override automatic equal sharing.
}

/** One real capacity booking per person/project, shared by all of their leadership roles. */
export async function syncLeadershipAllocations(tx: Prisma.TransactionClient, projectId: number, actorId: number | null, percentages: Record<string, number> = {}, now = new Date()) {
   const due = await tx.projectResourceAssignment.findMany({ where: { projectId, isLeadershipBooking: true, status: "RELEASE_SCHEDULED", plannedReleaseDate: { lte: now } } });
   for (const booking of due) {
      await detachProjectLeader(tx, projectId, booking.userId, booking.plannedReleaseDate!, actorId);
      await tx.projectResourceAssignment.update({ where: { id: booking.id }, data: { status: "RELEASED", actualReleaseDate: booking.plannedReleaseDate } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, targetUserId: booking.userId, action: "LEADERSHIP_ALLOCATION_RELEASED", details: JSON.stringify({ projectId, assignmentId: booking.id }) });
   }
   const project = await tx.project.findUnique({ where: { id: projectId }, include: { teams: { where: { active: true } } } });
   if (!project) throw new LeadershipRuleError("Project not found.");
   const live = project.status !== "COMPLETED" && project.status !== "CANCELLED";
   const leaderIds = live ? [...new Set([project.developmentManagerUserId, project.projectManagerUserId, project.deliveryManagerUserId, project.hopUserId, ...project.teams.map(t => t.teamLeadUserId)].filter((id): id is number => id != null))].sort((a, b) => a - b) : [];
   for (const id of Object.keys(percentages)) if (!leaderIds.includes(Number(id))) throw new LeadershipRuleError("Allocation can only be changed for a current project leader.");
   const managed = await tx.projectResourceAssignment.findMany({ where: { projectId, isLeadershipBooking: true, status: { in: ["ACTIVE", "PLANNED", "RELEASE_SCHEDULED"] } } });
   for (const booking of managed) {
      if (leaderIds.includes(booking.userId)) continue;
      await tx.projectResourceAssignment.update({ where: { id: booking.id }, data: booking.startDate > now ? { status: "CANCELLED" } : { status: "RELEASED", actualReleaseDate: now, releasedByUserId: actorId } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, targetUserId: booking.userId, action: "LEADERSHIP_ALLOCATION_RELEASED", details: JSON.stringify({ projectId, assignmentId: booking.id, at: now.toISOString() }) });
   }
   for (const userId of leaderIds) {
      // Match the serializable resource mutation path and serialize changes for this person.
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: userId }, select: { isActive: true, isSuspended: true, fullName: true } });
      if (!user?.isActive || user.isSuspended) throw new LeadershipRuleError("Project leaders must be active, non-suspended resources.");
      const rows = await tx.projectResourceAssignment.findMany({ where: { userId } });
      const startDate = project.startDate && project.startDate > now ? project.startDate : now;
      const endDate = project.expectedEndDate ? new Date(project.expectedEndDate.getTime() + 86_400_000) : null;
      if (endDate && endDate <= startDate) continue;
      const own = rows.filter(a => a.projectId === projectId && (isAssignmentEffective(a, now) || (["ACTIVE", "PLANNED", "RELEASE_SCHEDULED"].includes(a.status) && a.startDate >= now && isAssignmentEffective(a, a.startDate))));
      const explicit = percentages[String(userId)] !== undefined;
      if (own.length && !explicit && !own[0].isLeadershipBooking) continue;
      if (own.length > 1) throw new LeadershipRuleError(`${user.fullName} has multiple bookings on this project. Edit their individual assignments first.`);
      const existing = own[0];
      if (existing?.isLeadershipBooking && existing.status === "RELEASE_SCHEDULED") continue;
      const allocationPercentage = 100;
      const dates = existing?.isLeadershipBooking ? {
         startDate: existing.startDate > now && project.startDate && project.startDate > existing.startDate ? project.startDate : existing.startDate,
         plannedReleaseDate: endDate,
         status: existing.startDate > now ? "PLANNED" as const : "ACTIVE" as const,
      } : {};
      const proposed = existing ? { ...existing, ...dates, allocationPercentage } : { startDate, plannedReleaseDate: endDate, allocationPercentage };
      if (existing) {
         if (existing.allocationPercentage === allocationPercentage &&
            (!existing.isLeadershipBooking || (existing.startDate.getTime() === proposed.startDate.getTime() && existing.plannedReleaseDate?.getTime() === proposed.plannedReleaseDate?.getTime() && existing.status === dates.status))) continue;
         await tx.projectResourceAssignment.update({ where: { id: existing.id }, data: { ...dates, allocationPercentage } });
      } else {
         await tx.projectResourceAssignment.create({ data: {
            projectId, userId, isLeadershipBooking: true, allocationPercentage,
            projectRole: projectLeadershipRelations(project, userId).map(r => PROJECT_RELATION_LABEL[r]).join(" / "),
            startDate, plannedReleaseDate: endDate, status: startDate > now ? "PLANNED" : "ACTIVE", assignedByUserId: actorId,
         } });
      }
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, targetUserId: userId, action: "LEADERSHIP_ALLOCATION_SET", details: JSON.stringify({ projectId, before: existing?.allocationPercentage ?? null, after: allocationPercentage, defaulted: !explicit }) });
   }
}

export async function setLeadershipAllocation(projectId: number, userId: number, percentage: unknown, actorId: number) {
   if (!Number.isSafeInteger(projectId) || projectId <= 0 || !Number.isSafeInteger(userId) || userId <= 0) throw new LeadershipRuleError("Choose a valid project and leader.");
   const percent = leadershipPercentage(percentage);
   await prisma.$transaction(tx => syncLeadershipAllocations(tx, projectId, actorId, { [userId]: percent }), { isolationLevel: "Serializable" });
}
