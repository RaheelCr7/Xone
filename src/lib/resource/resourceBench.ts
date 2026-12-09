import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { userRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { formatCalendarDay } from "@/lib/leave/leaveRules";
import { resourceGroupFor } from "@/lib/resourceGroups";
import { requiresProject } from "@/lib/projectRequirement";

export async function getBenchUsers(actor?: UserWithRole) {
   const scopeUserIds = actor ? await getResourceScope(actor) : undefined;
   const activeUsers = await withAutomaticRelations(await prisma.user.findMany({
      where: { isActive: true, isSuperAdmin: false, ...(scopeUserIds ? { id: { in: scopeUserIds } } : {}) },
      select: {
         id: true,
         fullName: true,
         role: { select: { name: true, department: { select: { kind: true, name: true } } } },
         jobTitle: true,
         department: { select: { kind: true, id: true, name: true, unitId: true, unit: { select: { name: true } } } },
         reportsTo: { select: userRef },
         projectAssignments: {
            include: {
               project: { select: { id: true, name: true } },
            },
            orderBy: { startDate: "desc" },
         },
      },
   }));

   const today = new Date();

   return activeUsers
      // Only people in the Project Delivery unit are expected to be on a project; everyone else is never "bench".
      .filter((user) => requiresProject(user.department?.name, user.department?.kind))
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
         let last: { projectName: string; end: Date } | null = null;
         for (const a of user.projectAssignments) {
            if (a.status === "CANCELLED") continue;
            const ends = [a.plannedReleaseDate, a.actualReleaseDate].filter((d): d is Date => d !== null && d.getTime() <= today.getTime());
            if (ends.length === 0) continue;
            const end = new Date(Math.min(...ends.map((d) => d.getTime())));
            if (!last || end.getTime() > last.end.getTime()) last = { projectName: a.project.name, end };
         }
         const departmentName = user.department?.name ?? user.role?.department?.name ?? null;
         return {
            id: user.id,
            fullName: user.fullName,
            roleName: user.role?.name ?? null,
            jobTitle: user.jobTitle,
            departmentName,
            departmentId: user.department?.id ?? null,
            unitId: user.department?.unitId ?? null,
            managerName: user.reportsTo?.fullName ?? null,
            group: resourceGroupFor({ departmentName, roleName: user.role?.name ?? null }),
            lastProjectName: last?.projectName ?? null,
            benchSince: last ? formatCalendarDay(last.end) : null,
         };
      });
}
