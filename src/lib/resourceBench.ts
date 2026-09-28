import "server-only";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";

export async function getBenchUsers(actor?: UserWithRole) {
   const scopeUserIds = actor ? await getResourceScope(actor) : undefined;
   const activeUsers = await prisma.user.findMany({
      where: { isActive: true, ...(scopeUserIds ? { id: { in: scopeUserIds } } : {}) },
      select: {
         id: true,
         fullName: true,
         role: { select: { name: true } },
         jobTitle: true,
         department: { select: { name: true } },
         reportsTo: { select: { id: true, fullName: true } },
         projectAssignments: {
            include: {
               project: { select: { id: true, name: true } },
            },
            orderBy: { startDate: "desc" },
         },
      },
   });

   const today = new Date();

   return activeUsers
      .filter((user) => {
         const effective = user.projectAssignments.filter((a) =>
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
         );
         const total = effective.reduce((sum, a) => sum + a.allocationPercentage, 0);
         return total === 0;
      })
      .map((user) => {
         const lastAssignment = user.projectAssignments[0];
         return {
            id: user.id,
            fullName: user.fullName,
            roleName: user.role?.name ?? null,
            jobTitle: user.jobTitle,
            departmentName: user.department?.name ?? null,
            managerName: user.reportsTo?.fullName ?? null,
            lastProjectName: lastAssignment?.project?.name ?? null,
            lastProjectDate: lastAssignment?.startDate ?? null,
         };
      });
}
