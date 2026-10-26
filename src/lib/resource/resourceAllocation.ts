import "server-only";
import { prisma } from "@/lib/prisma";
import type { ProjectResourceAssignment } from "@/generated/prisma/client";
import { computeTotalAllocation, deriveUtilizationStatus, computeAvailableCapacity, isAssignmentEffective, type AllocationSummary, type EffectiveAssignment } from "@/lib/resourceAllocationMath";

export type { AllocationSummary };

function toEffectiveAssignment(a: ProjectResourceAssignment): EffectiveAssignment {
   return {
      allocationPercentage: a.allocationPercentage,
      startDate: a.startDate,
      plannedReleaseDate: a.plannedReleaseDate,
      actualReleaseDate: a.actualReleaseDate,
      status: a.status,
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
