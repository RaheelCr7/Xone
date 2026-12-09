import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { requiresProject } from "@/lib/projectRequirement";
import "server-only";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { resourceGroupFor, type ResourceGroup } from "@/lib/resourceGroups";
import { getLeaveOverlay, type LeaveOverlay } from "@/lib/leave/resourceOverlay";

export interface BoardRow {
   userId: number;
   fullName: string;
   roleName: string | null;
   jobTitle: string | null;
   departmentName: string | null;
   departmentId: number | null;
   unitId: number | null;
   /** False for people outside the Project Delivery unit: 0% allocation is normal for them, not bench. */
   requiresProject: boolean;
   /** Board tab this person belongs to (Development / PMO & PMA / Others). */
   group: ResourceGroup;
   discipline: string | null;
   projectAllocations: Map<number, number>;
   /** Derived (never stored): two or more effective assignments today. */
   isShared: boolean;
   totalAllocation: number;
   availableCapacity: number;
   status: "BENCH" | "PARTIALLY_AVAILABLE" | "FULLY_ALLOCATED" | "OVERALLOCATED";
   /** F3 overlay: leave is shown next to, never inside, the assignment-derived status. */
   leave: LeaveOverlay;
}

export interface BoardProject {
   id: number;
   name: string;
   projectCode: string;
}

export async function getAllocationBoard(actor?: UserWithRole): Promise<{ rows: BoardRow[]; projects: BoardProject[] }> {
   const today = new Date();
   const scopeUserIds = actor ? await getResourceScope(actor) : undefined;

   const users = await withAutomaticRelations(await prisma.user.findMany({
      where: { isActive: true, isSuperAdmin: false, ...(scopeUserIds ? { id: { in: scopeUserIds } } : {}) },
      select: {
         id: true,
         fullName: true,
         role: { select: { name: true, department: { select: { kind: true, name: true } } } },
         department: { select: { kind: true, id: true, name: true, unitId: true, unit: { select: { name: true } } } },
         jobTitle: true,
         discipline: true,
         projectAssignments: {
            where: { status: { not: "CANCELLED" } },
            include: { project: { select: { id: true, name: true, projectCode: true } } },
         },
      },
      orderBy: { fullName: "asc" },
   }));

   const projectIds = new Set<number>();
   for (const user of users) {
      for (const a of user.projectAssignments) {
         if (
            isAssignmentEffective(
               {
                  allocationPercentage: a.allocationPercentage,
                  startDate: a.startDate,
                  plannedReleaseDate: a.plannedReleaseDate,
                  actualReleaseDate: a.actualReleaseDate,
                  status: a.status,
               },
               today,
            )
         ) {
            projectIds.add(a.projectId);
         }
      }
   }

   const projects: BoardProject[] = Array.from(projectIds)
      .map((id) => {
         const user = users.find((u) => u.projectAssignments.some((a) => a.projectId === id));
         const assignment = user?.projectAssignments.find((a) => a.projectId === id);
         return assignment?.project;
      })
      .filter((p): p is BoardProject => !!p)
      .sort((a, b) => a.name.localeCompare(b.name));

   const overlay = await getLeaveOverlay(users.map((user) => user.id));
   const rows: BoardRow[] = users.map((user) => {
      const projectAllocations = new Map<number, number>();
      let totalAllocation = 0;
      let effectiveCount = 0;

      for (const a of user.projectAssignments) {
         if (
            isAssignmentEffective(
               {
                  allocationPercentage: a.allocationPercentage,
                  startDate: a.startDate,
                  plannedReleaseDate: a.plannedReleaseDate,
                  actualReleaseDate: a.actualReleaseDate,
                  status: a.status,
               },
               today,
            )
         ) {
            projectAllocations.set(a.projectId, (projectAllocations.get(a.projectId) ?? 0) + a.allocationPercentage);
            totalAllocation += a.allocationPercentage;
            effectiveCount++;
         }
      }

      let status: BoardRow["status"];
      totalAllocation = effectiveCount ? 100 : 0;
      if (totalAllocation === 0) status = "BENCH";
      else if (totalAllocation < 100) status = "PARTIALLY_AVAILABLE";
      else if (totalAllocation === 100) status = "FULLY_ALLOCATED";
      else status = "OVERALLOCATED";

      return {
         userId: user.id,
         fullName: user.fullName,
         roleName: user.role?.name ?? null,
         jobTitle: user.jobTitle,
         departmentName: user.department?.name ?? user.role?.department?.name ?? null,
         departmentId: user.department?.id ?? null,
         unitId: user.department?.unitId ?? null,
         requiresProject: requiresProject(user.department?.name, user.department?.kind),
         group: resourceGroupFor({ departmentName: user.department?.name ?? user.role?.department?.name ?? null, roleName: user.role?.name ?? null }),
         discipline: user.discipline,
         projectAllocations,
         isShared: projectAllocations.size >= 2,
         totalAllocation,
         availableCapacity: Math.max(0, 100 - totalAllocation),
         status,
         leave: overlay.get(user.id) ?? { status: "AVAILABLE", upcoming: null },
      };
   });

   return { rows, projects };
}

export async function getResourceDashboardStats(actor?: UserWithRole, onlyUserIds?: number[]) {
   const today = new Date();
   const actorScope = actor ? await getResourceScope(actor) : undefined;
   const scopeUserIds = onlyUserIds ? (actorScope ? onlyUserIds.filter((id) => actorScope.includes(id)) : onlyUserIds) : actorScope;
   const activeUsers = await withAutomaticRelations(await prisma.user.findMany({
      where: { isActive: true, isSuperAdmin: false, ...(scopeUserIds ? { id: { in: scopeUserIds } } : {}) },
      select: {
         department: { select: { kind: true, name: true, unit: { select: { name: true } } } },
         projectAssignments: {
            where: { status: { not: "CANCELLED" } },
         },
      },
   }));

   let totalResources = 0;
   let fullyAllocated = 0;
   let partiallyAvailable = 0;
   let bench = 0;
   let overallocated = 0;

   for (const user of activeUsers) {
      const total = user.projectAssignments
         .filter((a) =>
            isAssignmentEffective(
               {
                  allocationPercentage: a.allocationPercentage,
                  startDate: a.startDate,
                  plannedReleaseDate: a.plannedReleaseDate,
                  actualReleaseDate: a.actualReleaseDate,
                  status: a.status,
               },
               today,
            ),
         )
         .reduce((sum, a) => sum + a.allocationPercentage, 0);

      // Outside the Project Delivery unit, having no project is normal: not bench, not counted here.
      if (total === 0 && !requiresProject(user.department?.name, user.department?.kind)) continue;
      totalResources++;
      if (total === 0) bench++;
      else if (total < 100) partiallyAvailable++;
      else if (total === 100) fullyAllocated++;
      else overallocated++;
   }

   const upcomingReleases = await prisma.projectResourceAssignment.count({
         where: {
            ...(scopeUserIds ? { userId: { in: scopeUserIds } } : {}),
         status: "RELEASE_SCHEDULED",
         plannedReleaseDate: {
            gte: today,
            lte: new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000),
         },
      },
   });

   return { totalResources, fullyAllocated, partiallyAvailable, bench, overallocated, upcomingReleases };
}
