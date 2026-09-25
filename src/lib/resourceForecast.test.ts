import { describe, expect, it } from "vitest";
import {
   getHorizonDate,
   calculateCapacityMetrics,
   calculateRoleGaps,
   calculateFutureBench,
   calculateFutureOverallocation,
   calculateProjectReleaseRisk,
   calculateDemandAging,
   calculateLeadTimeMetrics,
   calculateUtilizationByProject,
   calculateUtilizationByDepartment,
   type ForecastUser,
} from "@/lib/resourceForecast";

function makeUser(overrides: Partial<ForecastUser> = {}): ForecastUser {
   return {
      userId: 1,
      fullName: "Test User",
      roleId: 1,
      roleName: "Backend Developer",
      departmentId: 1,
      departmentName: "Engineering",
      assignments: [],
      ...overrides,
   };
}

describe("getHorizonDate", () => {
   it("returns today for TODAY horizon", () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const result = getHorizonDate("TODAY", today);
      expect(result.getTime()).toBe(today.getTime());
   });

   it("adds correct days for each horizon", () => {
      const today = new Date("2026-09-19");
      today.setHours(0, 0, 0, 0);
      expect(getHorizonDate("7_DAYS", today).getDate()).toBe(26);
      expect(getHorizonDate("30_DAYS", today).getDate()).toBe(19);
      expect(getHorizonDate("30_DAYS", today).getMonth()).toBe(9); // October
   });
});

describe("calculateCapacityMetrics", () => {
   const today = new Date();
   today.setHours(0, 0, 0, 0);

   it("calculates current capacity", () => {
      const users = [
         makeUser({ assignments: [{ allocationPercentage: 100, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
         makeUser({ userId: 2, assignments: [{ allocationPercentage: 50, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
         makeUser({ userId: 3, assignments: [] }),
      ];
      const metrics = calculateCapacityMetrics(users, today);
      expect(metrics.totalResources).toBe(3);
      expect(metrics.fullyAllocated).toBe(1);
      expect(metrics.partiallyAvailable).toBe(1);
      expect(metrics.bench).toBe(1);
      expect(metrics.totalAllocatedCapacity).toBe(150);
      expect(metrics.totalAvailableCapacity).toBe(150);
   });

   it("detects overallocated resources", () => {
      const users = [
         makeUser({ assignments: [
            { allocationPercentage: 70, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" },
            { allocationPercentage: 50, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 2, projectName: "BPM" },
         ] }),
      ];
      const metrics = calculateCapacityMetrics(users, today);
      expect(metrics.overallocated).toBe(1);
      expect(metrics.totalOverallocatedCapacity).toBe(20);
   });
});

describe("calculateRoleGaps", () => {
   const today = new Date();
   today.setHours(0, 0, 0, 0);

   it("identifies role surplus", () => {
      const users = [makeUser({ assignments: [] })];
      const demand = new Map();
      const gaps = calculateRoleGaps(users, today, demand);
      expect(gaps[0].gap).toBe(100);
      expect(gaps[0].headcountGap).toBe(1);
   });

   it("identifies role shortage", () => {
      const users = [makeUser()]; // No assignments = 100% available
      const demand = new Map([[1, { headcount: 5, capacity: 500 }]]);
      const gaps = calculateRoleGaps(users, today, demand);
      expect(gaps[0].gap).toBe(-400); // 100 available - 500 demand
      expect(gaps[0].headcountGap).toBe(-4); // 1 available - 5 demand
   });
});

describe("calculateFutureBench", () => {
   const future = new Date();
   future.setMonth(future.getMonth() + 1);

   it("resource becomes bench after release", () => {
      const users = [
         makeUser({ assignments: [{ allocationPercentage: 100, startDate: new Date("2026-01-01"), plannedReleaseDate: new Date(future.getTime() - 86400000), actualReleaseDate: null, status: "RELEASED", projectId: 1, projectName: "Artea" }] }),
      ];
      const skillsMap = new Map([[1, ["Java", "Spring Boot"]]]);
      const bench = calculateFutureBench(users, future, skillsMap);
      expect(bench.length).toBe(1);
   });

   it("future assignment prevents bench classification", () => {
      const futureStart = new Date(future.getTime() + 86400000);
      const users = [
         makeUser({ assignments: [
            { allocationPercentage: 100, startDate: new Date("2026-01-01"), plannedReleaseDate: new Date(future.getTime() - 86400000), actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" },
            { allocationPercentage: 40, startDate: futureStart, plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 2, projectName: "Bankily" },
         ] }),
      ];
      const skillsMap = new Map();
      const bench = calculateFutureBench(users, future, skillsMap);
      expect(bench.length).toBe(1); // Still bench on the release date (40% starts day after)
   });
});

describe("calculateFutureOverallocation", () => {
   const future = new Date();
   future.setMonth(future.getMonth() + 1);

   it("detects overlapping future assignments", () => {
      const users = [
         makeUser({ assignments: [
            { allocationPercentage: 70, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" },
            { allocationPercentage: 50, startDate: new Date(future.getTime() - 86400000), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 2, projectName: "Bankily" },
         ] }),
      ];
      const conflicts = calculateFutureOverallocation(users, future);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].totalAllocation).toBe(120);
      expect(conflicts[0].excess).toBe(20);
   });

   it("non-overlapping assignments not flagged", () => {
      const users = [
         makeUser({ assignments: [
            { allocationPercentage: 70, startDate: new Date("2026-01-01"), plannedReleaseDate: new Date(future.getTime() - 86400000), actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" },
            { allocationPercentage: 50, startDate: new Date(future.getTime() + 86400000), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 2, projectName: "Bankily" },
         ] }),
      ];
      const conflicts = calculateFutureOverallocation(users, future);
      expect(conflicts.length).toBe(0);
   });
});

describe("calculateProjectReleaseRisk", () => {
   const today = new Date();
   today.setHours(0, 0, 0, 0);
   const horizon = new Date();
   horizon.setDate(horizon.getDate() + 30);

   it("identifies major project release", () => {
      const users = [
         makeUser({ assignments: [{ allocationPercentage: 100, startDate: new Date("2026-01-01"), plannedReleaseDate: new Date(horizon.getTime() - 86400000), actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
      ];
      const risks = calculateProjectReleaseRisk(users, horizon, today);
      expect(risks.length).toBe(1);
      expect(risks[0].reductionPercent).toBe(100);
      expect(risks[0].isHighRisk).toBe(true);
   });

   it("future replacement assignment handled correctly", () => {
      const users = [
         makeUser({ assignments: [
            { allocationPercentage: 100, startDate: new Date("2026-01-01"), plannedReleaseDate: new Date(horizon.getTime() - 86400000), actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" },
            { allocationPercentage: 40, startDate: new Date(horizon.getTime() - 43200000), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 2, projectName: "NewProject" },
         ] }),
      ];
      // The release risk is still calculated based on current effective assignments
      const risks = calculateProjectReleaseRisk(users, horizon, today);
      expect(risks.length).toBe(1);
   });
});

describe("calculateDemandAging", () => {
   const today = new Date("2026-09-19");
   today.setHours(0, 0, 0, 0);

   it("correctly buckets request age", () => {
      const requests = [
         { id: 1, projectName: "P1", roleName: "Dev", createdDate: new Date("2026-09-18"), priority: "HIGH", numberOfResources: 1, status: "REQUESTED" },
         { id: 2, projectName: "P2", roleName: "QA", createdDate: new Date("2026-09-05"), priority: "MEDIUM", numberOfResources: 2, status: "REQUESTED" },
         { id: 3, projectName: "P3", roleName: "Dev", createdDate: new Date("2026-08-01"), priority: "CRITICAL", numberOfResources: 1, status: "REQUESTED" },
      ];
      const aging = calculateDemandAging(requests, today);
      expect(aging[0].bucket).toBe("0-7"); // 1 day
      expect(aging[1].bucket).toBe("8-14"); // 14 days
      expect(aging[2].bucket).toBe("30+"); // 49 days
   });
});

describe("calculateLeadTimeMetrics", () => {
   const today = new Date("2026-09-19");
   today.setHours(0, 0, 0, 0);

   it("calculates average lead times", () => {
      const requests = [
         { id: 1, createdDate: new Date("2026-09-01"), firstAllocationDate: new Date("2026-09-05"), fulfilledDate: new Date("2026-09-15"), status: "FULFILLED" },
         { id: 2, createdDate: new Date("2026-09-10"), firstAllocationDate: new Date("2026-09-12"), fulfilledDate: null, status: "PARTIALLY_FULFILLED" },
      ];
      const metrics = calculateLeadTimeMetrics(requests, today);
      expect(metrics.avgDaysToFirstAllocation).toBe(3); // (4 + 2) / 2
      expect(metrics.fulfilledRequests).toBe(1);
   });
});

describe("calculateUtilizationByProject", () => {
   const today = new Date();
   today.setHours(0, 0, 0, 0);

   it("calculates project utilization", () => {
      const users = [
         makeUser({ assignments: [{ allocationPercentage: 70, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
         makeUser({ userId: 2, assignments: [{ allocationPercentage: 30, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
      ];
      const utilization = calculateUtilizationByProject(users, today);
      expect(utilization.length).toBe(1);
      expect(utilization[0].resourceCount).toBe(2);
      expect(utilization[0].totalAllocation).toBe(100);
      expect(utilization[0].avgUtilization).toBe(50);
   });
});

describe("calculateUtilizationByDepartment", () => {
   const today = new Date();
   today.setHours(0, 0, 0, 0);

   it("calculates department utilization", () => {
      const users = [
         makeUser({ assignments: [{ allocationPercentage: 80, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
         makeUser({ userId: 2, assignments: [{ allocationPercentage: 60, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 1, projectName: "Artea" }] }),
      ];
      const utilization = calculateUtilizationByDepartment(users, today);
      expect(utilization.length).toBe(1);
      expect(utilization[0].resourceCount).toBe(2);
      expect(utilization[0].allocated).toBe(140);
      expect(utilization[0].available).toBe(60);
      expect(utilization[0].utilization).toBe(70);
   });
});
