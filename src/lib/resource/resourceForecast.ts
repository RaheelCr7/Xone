import { automaticShare } from "./automaticAllocation";
import { localDayStart } from "@/lib/dates";
// Pure forecasting math — no server-only/Prisma imports for testability.
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";

interface ForecastAssignment {
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   actualReleaseDate: Date | null;
   status: string;
   projectId: number;
   projectName: string;
}

export interface ForecastUser {
   userId: number;
   fullName: string;
   roleId: number | null;
   roleName: string | null;
   departmentId: number | null;
   departmentName: string | null;
   /** False for people outside the Project Delivery unit; idle ones aren't bench or spare capacity. Defaults to true. */
   requiresProject?: boolean;
   assignments: ForecastAssignment[];
   automaticSharing?: boolean;
}

function automaticForecast(users: ForecastUser[], at: Date): ForecastUser[] {
   return users.map(user => {
      if (!user.automaticSharing) return user;
      const all = user.assignments.map((row, id) => ({ ...row, id, userId: user.userId }));
      return { ...user, assignments: all.map(row => ({ ...row, allocationPercentage: automaticShare(row, all, at) })) };
   });
}

/** True when this person has nothing allocated and isn't expected to be on a project. */
function idleByDesign(user: ForecastUser, allocation: number): boolean {
   return allocation === 0 && user.requiresProject === false;
}

export const FORECAST_HORIZONS = ["TODAY", "7_DAYS", "30_DAYS", "60_DAYS", "90_DAYS"] as const;
export type ForecastHorizon = (typeof FORECAST_HORIZONS)[number];

export function getHorizonDate(horizon: ForecastHorizon, fromDate: Date = new Date()): Date {
   const d = localDayStart(fromDate);
   switch (horizon) {
      case "TODAY":
         return d;
      case "7_DAYS":
         d.setDate(d.getDate() + 7);
         return d;
      case "30_DAYS":
         d.setDate(d.getDate() + 30);
         return d;
      case "60_DAYS":
         d.setDate(d.getDate() + 60);
         return d;
      case "90_DAYS":
         d.setDate(d.getDate() + 90);
         return d;
   }
}

export interface CapacityMetrics {
   totalResources: number;
   fullyAllocated: number;
   partiallyAvailable: number;
   bench: number;
   overallocated: number;
   totalAllocatedCapacity: number;
   totalAvailableCapacity: number;
   totalOverallocatedCapacity: number;
}

export function calculateCapacityMetrics(users: ForecastUser[], effectiveDate: Date): CapacityMetrics {
   users = automaticForecast(users, effectiveDate);
   let fullyAllocated = 0;
   let partiallyAvailable = 0;
   let bench = 0;
   let overallocated = 0;
   let totalAllocatedCapacity = 0;
   let totalAvailableCapacity = 0;
   let totalOverallocatedCapacity = 0;
   let counted = 0;

   for (const user of users) {
      let allocation = 0;
      for (const a of user.assignments) {
         if (!isAssignmentEffective(a, effectiveDate)) continue;
         allocation += a.allocationPercentage;
      }
      if (idleByDesign(user, allocation)) continue;
      counted++;

      totalAllocatedCapacity += allocation;
      totalAvailableCapacity += Math.max(0, 100 - allocation);

      if (allocation === 0) bench++;
      else if (allocation < 100) partiallyAvailable++;
      else if (allocation === 100) fullyAllocated++;
      else {
         overallocated++;
         totalOverallocatedCapacity += allocation - 100;
      }
   }

   return {
      totalResources: counted,
      fullyAllocated,
      partiallyAvailable,
      bench,
      overallocated,
      totalAllocatedCapacity,
      totalAvailableCapacity,
      totalOverallocatedCapacity,
   };
}

export interface RoleGap {
   roleId: number;
   roleName: string;
   availableCapacity: number;
   demand: number;
   gap: number;
   headcountDemand: number;
   headcountSupply: number;
   headcountGap: number;
}

export function calculateRoleGaps(
   users: ForecastUser[],
   effectiveDate: Date,
   demandByRole: Map<number, { headcount: number; capacity: number }>,
): RoleGap[] {
   users = automaticForecast(users, effectiveDate);
   const supplyByRole = new Map<number, { capacity: number; headcount: number; name: string }>();

   for (const user of users) {
      if (user.roleId === null) continue;
      let allocation = 0;
      for (const a of user.assignments) {
         if (!isAssignmentEffective(a, effectiveDate)) continue;
         allocation += a.allocationPercentage;
      }
      const available = Math.max(0, 100 - allocation);
      const existing = supplyByRole.get(user.roleId) ?? { capacity: 0, headcount: 0, name: user.roleName || "Unknown" };
      existing.capacity += available;
      existing.headcount += available > 0 ? 1 : 0;
      supplyByRole.set(user.roleId, existing);
   }

   const allRoleIds = new Set([...supplyByRole.keys(), ...demandByRole.keys()]);
   const gaps: RoleGap[] = [];

   for (const roleId of allRoleIds) {
      const supply = supplyByRole.get(roleId) ?? { capacity: 0, headcount: 0, name: "Unknown" };
      const demand = demandByRole.get(roleId) ?? { headcount: 0, capacity: 0 };
      gaps.push({
         roleId,
         roleName: supply.name,
         availableCapacity: supply.capacity,
         demand: demand.capacity,
         gap: supply.capacity - demand.capacity,
         headcountDemand: demand.headcount,
         headcountSupply: supply.headcount,
         headcountGap: supply.headcount - demand.headcount,
      });
   }

   return gaps.sort((a, b) => a.gap - b.gap);
}

export interface FutureBenchEntry {
   userId: number;
   fullName: string;
   currentProject: string | null;
   benchFrom: Date;
   skills: string[];
   kpiStatus: string | null;
}

export function calculateFutureBench(
   users: ForecastUser[],
   futureDate: Date,
   skillsMap: Map<number, string[]>,
): FutureBenchEntry[] {
   users = automaticForecast(users, futureDate);
   const bench: FutureBenchEntry[] = [];

   for (const user of users) {
      let allocation = 0;
      let currentProject: string | null = null;
      for (const a of user.assignments) {
         if (!isAssignmentEffective(a, futureDate)) continue;
         allocation += a.allocationPercentage;
         if (a.allocationPercentage > 0) currentProject = a.projectName;
      }
      if (allocation === 0 && !idleByDesign(user, allocation)) {
         bench.push({
            userId: user.userId,
            fullName: user.fullName,
            currentProject,
            benchFrom: futureDate,
            skills: skillsMap.get(user.userId) ?? [],
            kpiStatus: null,
         });
      }
   }
   return bench;
}

export interface FutureConflict {
   userId: number;
   fullName: string;
   period: string;
   totalAllocation: number;
   projects: { name: string; allocation: number }[];
   excess: number;
}

export function calculateFutureOverallocation(users: ForecastUser[], futureDate: Date): FutureConflict[] {
   users = automaticForecast(users, futureDate);
   const conflicts: FutureConflict[] = [];

   for (const user of users) {
      let allocation = 0;
      const activeProjects: { name: string; allocation: number }[] = [];
      for (const a of user.assignments) {
         if (!isAssignmentEffective(a, futureDate)) continue;
         allocation += a.allocationPercentage;
         if (a.allocationPercentage > 0) activeProjects.push({ name: a.projectName, allocation: a.allocationPercentage });
      }
      if (allocation > 100) {
         conflicts.push({
            userId: user.userId,
            fullName: user.fullName,
            period: futureDate.toISOString().slice(0, 10),
            totalAllocation: allocation,
            projects: activeProjects,
            excess: allocation - 100,
         });
      }
   }
   return conflicts;
}

/** Detects any overallocation that occurs within [fromDate, throughDate]. */
export function calculateHorizonOverallocation(users: ForecastUser[], fromDate: Date, throughDate: Date): FutureConflict[] {
   const dates = new Set<number>([fromDate.getTime(), throughDate.getTime()]);
   for (const user of users) for (const assignment of user.assignments) {
      if (assignment.startDate >= fromDate && assignment.startDate <= throughDate) dates.add(assignment.startDate.getTime());
      const end = assignment.actualReleaseDate ?? assignment.plannedReleaseDate;
      if (end && end >= fromDate && end <= throughDate) dates.add(end.getTime());
   }
   const deduped = new Map<number, FutureConflict>();
   for (const time of dates) {
      for (const conflict of calculateFutureOverallocation(users, new Date(time))) {
         const prior = deduped.get(conflict.userId);
         if (!prior || conflict.totalAllocation > prior.totalAllocation) deduped.set(conflict.userId, conflict);
      }
   }
   return [...deduped.values()].sort((a, b) => b.excess - a.excess);
}

export interface ProjectReleaseRisk {
   projectId: number;
   projectName: string;
   currentCapacity: number;
   releasingCapacity: number;
   remainingCapacity: number;
   reductionPercent: number;
   releasingResources: { name: string; allocation: number; releaseDate: Date }[];
   isHighRisk: boolean;
}

export function calculateProjectReleaseRisk(
   users: ForecastUser[],
   horizonDate: Date,
   currentDate: Date,
   warningThreshold = 25,
): ProjectReleaseRisk[] {
   users = automaticForecast(users, currentDate);
   const horizonTime = horizonDate.getTime();
   const currentTime = currentDate.getTime();
   const projectMap = new Map<number, {
      projectId: number;
      name: string;
      currentCapacity: number;
      releasingCapacity: number;
      releasingResources: { name: string; allocation: number; releaseDate: Date }[];
   }>();

   for (const user of users) {
      for (const a of user.assignments) {
         const isCurrentlyEffective = isAssignmentEffective(a, currentDate);
         if (!isCurrentlyEffective) continue;

         const proj = projectMap.get(a.projectId) ?? {
            projectId: a.projectId,
            name: a.projectName,
            currentCapacity: 0,
            releasingCapacity: 0,
            releasingResources: [],
         };
         proj.currentCapacity += a.allocationPercentage;

         if (a.plannedReleaseDate &&
             a.plannedReleaseDate.getTime() > currentTime &&
             a.plannedReleaseDate.getTime() <= horizonTime) {
            proj.releasingCapacity += a.allocationPercentage;
            proj.releasingResources.push({
               name: user.fullName,
               allocation: a.allocationPercentage,
               releaseDate: a.plannedReleaseDate,
            });
         }
         projectMap.set(a.projectId, proj);
      }
   }

   return Array.from(projectMap.values())
      .filter((p) => p.releasingCapacity > 0)
      .map((p) => {
         const reductionPercent = p.currentCapacity > 0 ? Math.round((p.releasingCapacity / p.currentCapacity) * 100) : 0;
      return {
         projectId: p.projectId,
            projectName: p.name,
            currentCapacity: p.currentCapacity,
            releasingCapacity: p.releasingCapacity,
            remainingCapacity: p.currentCapacity - p.releasingCapacity,
            reductionPercent,
            releasingResources: p.releasingResources,
            isHighRisk: reductionPercent > warningThreshold,
         };
      })
      .sort((a, b) => b.reductionPercent - a.reductionPercent);
}

export interface DemandAgingEntry {
   requestId: number;
   projectName: string;
   roleName: string | null;
   ageDays: number;
   bucket: "0-7" | "8-14" | "15-30" | "30+";
   priority: string;
   numberOfResources: number;
}

export function calculateDemandAging(
   requests: {
      id: number;
      projectName: string;
      roleName: string | null;
      createdDate: Date;
      priority: string;
      numberOfResources: number;
      status: string;
   }[],
   currentDate: Date,
): DemandAgingEntry[] {
   const currentTime = currentDate.getTime();
   return requests
      .filter((r) => r.status !== "FULFILLED" && r.status !== "REJECTED" && r.status !== "CANCELLED")
      .map((r) => {
         const ageMs = currentTime - r.createdDate.getTime();
         const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));
         let bucket: DemandAgingEntry["bucket"];
         if (ageDays <= 7) bucket = "0-7";
         else if (ageDays <= 14) bucket = "8-14";
         else if (ageDays <= 30) bucket = "15-30";
         else bucket = "30+";
         return {
            requestId: r.id,
            projectName: r.projectName,
            roleName: r.roleName,
            ageDays,
            bucket,
            priority: r.priority,
            numberOfResources: r.numberOfResources,
         };
      });
}

export interface LeadTimeMetrics {
   avgDaysToFirstAllocation: number;
   avgDaysToFulfillment: number;
   medianDaysToFirstAllocation: number;
   totalRequests: number;
   fulfilledRequests: number;
}

export function calculateLeadTimeMetrics(
   requests: {
      id: number;
      createdDate: Date;
      firstAllocationDate: Date | null;
      fulfilledDate: Date | null;
      status: string;
   }[],
   currentDate: Date,
): LeadTimeMetrics {
   const firstAllocTimes: number[] = [];
   const fulfillmentTimes: number[] = [];
   let fulfilledCount = 0;
   const currentTime = currentDate.getTime();

   for (const r of requests) {
      if (r.firstAllocationDate) {
         const days = Math.floor((r.firstAllocationDate.getTime() - r.createdDate.getTime()) / (1000 * 60 * 60 * 24));
         firstAllocTimes.push(days);
      }
      if (r.fulfilledDate) {
         const days = Math.floor((r.fulfilledDate.getTime() - r.createdDate.getTime()) / (1000 * 60 * 60 * 24));
         fulfillmentTimes.push(days);
         fulfilledCount++;
      } else if (r.status === "FULFILLED") {
         const days = Math.floor((currentTime - r.createdDate.getTime()) / (1000 * 60 * 60 * 24));
         fulfillmentTimes.push(days);
         fulfilledCount++;
      }
   }

   const avg = (arr: number[]) => arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
   const median = (arr: number[]) => {
      if (arr.length === 0) return 0;
      const sorted = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 !== 0 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
   };

   return {
      avgDaysToFirstAllocation: avg(firstAllocTimes),
      avgDaysToFulfillment: avg(fulfillmentTimes),
      medianDaysToFirstAllocation: median(firstAllocTimes),
      totalRequests: requests.length,
      fulfilledRequests: fulfilledCount,
   };
}

export interface UtilizationByProject {
   projectId: number;
   projectName: string;
   resourceCount: number;
   totalAllocation: number;
   avgUtilization: number;
}

export function calculateUtilizationByProject(users: ForecastUser[], effectiveDate: Date): UtilizationByProject[] {
   users = automaticForecast(users, effectiveDate);
   const projectMap = new Map<number, { name: string; totalAlloc: number; resources: Set<number> }>();

   for (const user of users) {
      for (const a of user.assignments) {
         if (!isAssignmentEffective(a, effectiveDate)) continue;

         const proj = projectMap.get(a.projectId) ?? { name: a.projectName, totalAlloc: 0, resources: new Set() };
         proj.totalAlloc += a.allocationPercentage;
         proj.resources.add(user.userId);
         projectMap.set(a.projectId, proj);
      }
   }

   return Array.from(projectMap.entries()).map(([projectId, p]) => ({
      projectId,
      projectName: p.name,
      resourceCount: p.resources.size,
      totalAllocation: p.totalAlloc,
      avgUtilization: p.resources.size > 0 ? Math.round(p.totalAlloc / p.resources.size) : 0,
   }));
}

export interface UtilizationByDepartment {
   departmentId: number | null;
   departmentName: string;
   resourceCount: number;
   allocated: number;
   available: number;
   utilization: number;
}

export function calculateUtilizationByDepartment(users: ForecastUser[], effectiveDate: Date): UtilizationByDepartment[] {
   users = automaticForecast(users, effectiveDate);
   const deptMap = new Map<number | null, { name: string; totalAlloc: number; available: number; count: number }>();

   for (const user of users) {
      let allocation = 0;
      for (const a of user.assignments) {
         if (!isAssignmentEffective(a, effectiveDate)) continue;
         allocation += a.allocationPercentage;
      }
      if (idleByDesign(user, allocation)) continue;
      const dept = deptMap.get(user.departmentId) ?? { name: user.departmentName ?? "Unassigned", totalAlloc: 0, available: 0, count: 0 };
      dept.totalAlloc += allocation;
      // Capacity is a sum of each person's free capacity. An overallocated
      // person cannot cancel capacity belonging to another person.
      dept.available += Math.max(0, 100 - allocation);
      dept.count++;
      deptMap.set(user.departmentId, dept);
   }

   return Array.from(deptMap.entries()).map(([deptId, d]) => ({
      departmentId: deptId,
      departmentName: d.name,
      resourceCount: d.count,
      allocated: d.totalAlloc,
      available: d.available,
      utilization: d.count > 0 ? Math.round((d.totalAlloc / (d.count * 100)) * 100) : 0,
   }));
}
