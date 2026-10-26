import "server-only";
import { prisma } from "@/lib/prisma";
import type { ProjectResourceAssignment } from "@/generated/prisma/client";
import {
   computeTotalAllocation,
   deriveUtilizationStatus,
   computeAvailableCapacity,
   isAssignmentEffective,
   UTILIZATION_LABEL,
   type AllocationSummary,
   type EffectiveAssignment,
} from "@/lib/resourceAllocationMath";

export type { AllocationSummary, EffectiveAssignment };
export { computeTotalAllocation, deriveUtilizationStatus, computeAvailableCapacity, isAssignmentEffective, UTILIZATION_LABEL };

function toEffectiveAssignment(a: ProjectResourceAssignment): EffectiveAssignment {
   return {
      allocationPercentage: a.allocationPercentage,
      startDate: a.startDate,
      plannedReleaseDate: a.plannedReleaseDate,
      actualReleaseDate: a.actualReleaseDate,
      status: a.status,
   };
}

export async function getUserAllocationSummary(
   userId: number,
   effectiveDate: Date = new Date(),
): Promise<AllocationSummary> {
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: { userId },
   });
   const effective = assignments
      .map(toEffectiveAssignment)
      .filter((a) => isAssignmentEffective(a, effectiveDate));
   const totalAllocation = computeTotalAllocation(effective, effectiveDate);
   return {
      totalAllocation,
      availableCapacity: computeAvailableCapacity(totalAllocation),
      utilizationStatus: deriveUtilizationStatus(totalAllocation),
   };
}

export async function getAllUsersAllocationSummaries(
   effectiveDate: Date = new Date(),
): Promise<Map<number, AllocationSummary>> {
   const users = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
   });
   // Cancelled rows are never effective and inactive people are not summarised, so neither needs loading.
   const assignments = await prisma.projectResourceAssignment.findMany({ where: { status: { not: "CANCELLED" }, user: { isActive: true } } });

   const byUser = new Map<number, EffectiveAssignment[]>();
   for (const a of assignments) {
      const list = byUser.get(a.userId) ?? [];
      list.push(toEffectiveAssignment(a));
      byUser.set(a.userId, list);
   }

   const result = new Map<number, AllocationSummary>();
   for (const user of users) {
      const userAssignments = byUser.get(user.id) ?? [];
      const effective = userAssignments.filter((a) => isAssignmentEffective(a, effectiveDate));
      const totalAllocation = computeTotalAllocation(effective, effectiveDate);
      result.set(user.id, {
         totalAllocation,
         availableCapacity: computeAvailableCapacity(totalAllocation),
         utilizationStatus: deriveUtilizationStatus(totalAllocation),
      });
   }
   return result;
}

export async function checkOverallocation(
   userId: number,
   additionalAllocation: number,
   excludeAssignmentId?: number,
   effectiveDate: Date = new Date(),
): Promise<{ wouldBeTotal: number; isOverallocated: boolean }> {
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: {
         userId,
         ...(excludeAssignmentId ? { id: { not: excludeAssignmentId } } : {}),
      },
   });
   const effective = assignments
      .map(toEffectiveAssignment)
      .filter((a) => isAssignmentEffective(a, effectiveDate));
   const currentTotal = computeTotalAllocation(effective, effectiveDate);
   const wouldBeTotal = currentTotal + additionalAllocation;
   return { wouldBeTotal, isOverallocated: wouldBeTotal > 100 };
}
