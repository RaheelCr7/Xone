import { describe, expect, it } from "vitest";
import { buildUnitStats, unitSplitsFor } from "./unitsCore";

const departmentUnit = new Map<number, number | null>([[10, 1], [11, 1], [20, 4]]);
const projectUnit = new Map<number, number | null>([[100, 1], [101, 1], [200, 4]]);
const people = [
   { id: 1, fullName: "A", departmentId: 10 },
   { id: 2, fullName: "B", departmentId: 11 },
   { id: 3, fullName: "C", departmentId: 20 },
   { id: 4, fullName: "D", departmentId: null },
];
const assignments = [
   { userId: 1, projectId: 100, allocation: 60 },
   { userId: 1, projectId: 200, allocation: 40 },
   { userId: 2, projectId: 101, allocation: 100 },
   { userId: 4, projectId: 100, allocation: 50 },
];

describe("buildUnitStats", () => {
   const stats = buildUnitStats({ unitIds: [1, 4, 5], departmentUnit, projectUnit, people, assignments });

   it("counts people from departments and from project assignments", () => {
      expect(stats.get(1)?.people).toBe(3);
      expect(stats.get(4)?.people).toBe(2);
   });

   it("averages the allocation on the unit's own projects", () => {
      expect(stats.get(1)?.allocatedPercent).toBe(70);
      expect(stats.get(4)?.allocatedPercent).toBe(20);
   });

   it("counts bench as home people with no assignment anywhere", () => {
      expect(stats.get(1)?.bench).toBe(0);
      expect(stats.get(4)?.bench).toBe(1);
   });

   it("reports no bench for units whose people are not expected to be on a project", () => {
      const delivery = buildUnitStats({ unitIds: [1, 4], departmentUnit, projectUnit, people, assignments, projectUnitIds: new Set([1]) });
      expect(delivery.get(4)?.bench).toBe(0);
      expect(delivery.get(1)?.bench).toBe(stats.get(1)?.bench);
   });

   it("handles an empty unit", () => {
      expect(stats.get(5)).toEqual({ unitId: 5, people: 0, allocatedPeople: 0, allocatedPercent: 0, bench: 0, departmentCount: 0, projectCount: 0 });
   });

   it("counts a shared person once per unit and excludes zero allocations", () => {
      const result = buildUnitStats({ unitIds: [1], departmentUnit, projectUnit, people, assignments: [...assignments, { userId: 1, projectId: 101, allocation: 20 }, { userId: 3, projectId: 100, allocation: 0 }] });
      expect(result.get(1)?.allocatedPeople).toBe(3);
   });

   it("counts departments and projects per unit", () => {
      expect(stats.get(1)?.departmentCount).toBe(2);
      expect(stats.get(1)?.projectCount).toBe(2);
   });
});

describe("unitSplitsFor", () => {
   it("splits a shared person across units", () => {
      expect(unitSplitsFor(1, projectUnit, assignments)).toEqual([{ unitId: 1, allocation: 60 }, { unitId: 4, allocation: 40 }]);
   });

   it("returns nothing for someone with no assignments", () => {
      expect(unitSplitsFor(3, projectUnit, assignments)).toEqual([]);
   });
});
