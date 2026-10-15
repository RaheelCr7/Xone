import { requiresProject } from "@/lib/projectRequirement";
import "server-only";
import { prisma } from "@/lib/prisma";
import {
   getHorizonDate,
   calculateCapacityMetrics,
   calculateRoleGaps,
   calculateFutureBench,
   calculateFutureOverallocation,
   calculateHorizonOverallocation,
   calculateProjectReleaseRisk,
   calculateDemandAging,
   calculateLeadTimeMetrics,
   calculateUtilizationByProject,
   calculateUtilizationByDepartment,
   type ForecastUser,
   type ForecastHorizon,
} from "@/lib/resourceForecast";
import { listApprovedLeave } from "@/lib/leave/availability";
import { formatLeaveRange, localCalendarDay } from "@/lib/leave/leaveRules";

export {
   getHorizonDate,
   calculateCapacityMetrics,
   calculateFutureBench,
   calculateFutureOverallocation,
   calculateHorizonOverallocation,
   calculateProjectReleaseRisk,
   calculateDemandAging,
   calculateLeadTimeMetrics,
   calculateUtilizationByProject,
   calculateUtilizationByDepartment,
};

export type { ForecastUser, ForecastHorizon };

export async function getForecastUsers(): Promise<ForecastUser[]> {
   const users = await prisma.user.findMany({
      where: { isActive: true },
      select: {
         id: true,
         fullName: true,
         roleId: true,
         role: { select: { id: true, name: true } },
         departmentId: true,
         department: { select: { id: true, name: true, unit: { select: { name: true } } } },
         projectAssignments: {
            select: {
               allocationPercentage: true,
               startDate: true,
               plannedReleaseDate: true,
               actualReleaseDate: true,
               status: true,
               projectId: true,
               project: { select: { id: true, name: true } },
            },
         },
      },
   });

   return users.map((u) => ({
      userId: u.id,
      fullName: u.fullName,
      roleId: u.roleId,
      roleName: u.role?.name ?? null,
      departmentId: u.departmentId,
      departmentName: u.department?.name ?? null,
      requiresProject: requiresProject(u.department?.unit?.name),
      assignments: u.projectAssignments.map((a) => ({
         allocationPercentage: a.allocationPercentage,
         startDate: a.startDate,
         plannedReleaseDate: a.plannedReleaseDate,
         actualReleaseDate: a.actualReleaseDate,
         status: a.status,
         projectId: a.projectId,
         projectName: a.project.name,
      })),
   }));
}

export async function getDemandByRole(horizon: ForecastHorizon): Promise<Map<number, { headcount: number; capacity: number }>> {
   const horizonDate = getHorizonDate(horizon);
   const openRequests = await prisma.resourceRequest.findMany({
      where: {
         status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] },
         requiredFromDate: { lte: horizonDate },
      },
      select: {
         numberOfResources: true,
         allocationPercentage: true,
         requiredStaffRoleId: true,
         _count: { select: { assignments: true } },
      },
   });

   const demandByRole = new Map<number, { headcount: number; capacity: number }>();
   for (const req of openRequests) {
      if (!req.requiredStaffRoleId) continue;
      const remaining = Math.max(0, req.numberOfResources - req._count.assignments);
      const existing = demandByRole.get(req.requiredStaffRoleId) ?? { headcount: 0, capacity: 0 };
      existing.headcount += remaining;
      existing.capacity += remaining * req.allocationPercentage;
      demandByRole.set(req.requiredStaffRoleId, existing);
   }
   return demandByRole;
}

export async function getSkillsMap(): Promise<Map<number, string[]>> {
   const userSkills = await prisma.userSkill.findMany({
      include: { skill: { select: { name: true } } },
   });
   const map = new Map<number, string[]>();
   for (const us of userSkills) {
      const existing = map.get(us.userId) ?? [];
      existing.push(us.skill.name);
      map.set(us.userId, existing);
   }
   return map;
}

export interface ForecastSnapshot {
   horizon: ForecastHorizon;
   effectiveDate: Date;
   metrics: ReturnType<typeof calculateCapacityMetrics>;
   roleGaps: ReturnType<typeof calculateRoleGaps>;
   futureBench: ReturnType<typeof calculateFutureBench>;
   futureConflicts: ReturnType<typeof calculateFutureOverallocation>;
   projectRisks: ReturnType<typeof calculateProjectReleaseRisk>;
   /** F3: approved leave inside the horizon, shown as an overlay. Capacity metrics above are NOT reduced by leave. */
   leaveOverlay: { from: Date; to: Date; people: { userId: number; fullName: string; spans: string[] }[] };
}

export async function getFullForecast(horizon: ForecastHorizon): Promise<ForecastSnapshot> {
   const [users, demandByRole, skillsMap] = await Promise.all([
      getForecastUsers(),
      getDemandByRole(horizon),
      getSkillsMap(),
   ]);
   const effectiveDate = getHorizonDate(horizon);
   const today = new Date();
   today.setHours(0, 0, 0, 0);

   const leaveFrom = localCalendarDay();
   const leaveTo = new Date(Date.UTC(effectiveDate.getFullYear(), effectiveDate.getMonth(), effectiveDate.getDate()));
   const leaveSpans = await listApprovedLeave(users.map((user) => user.userId), leaveFrom, leaveTo < leaveFrom ? leaveFrom : leaveTo);
   const leavePeople = users
      .map((user) => ({ userId: user.userId, fullName: user.fullName, spans: leaveSpans.filter((span) => span.userId === user.userId).map((span) => formatLeaveRange(span)) }))
      .filter((person) => person.spans.length > 0);

   return {
      horizon,
      effectiveDate,
      leaveOverlay: { from: leaveFrom, to: leaveTo, people: leavePeople },
      metrics: calculateCapacityMetrics(users, effectiveDate),
      roleGaps: calculateRoleGaps(users, effectiveDate, demandByRole),
      futureBench: calculateFutureBench(users, effectiveDate, skillsMap),
      // Horizon conflicts evaluate all assignment start/release boundaries,
      // rather than only the final snapshot date.
      futureConflicts: calculateHorizonOverallocation(users, today, effectiveDate),
      projectRisks: calculateProjectReleaseRisk(users, effectiveDate, today),
   };
}
