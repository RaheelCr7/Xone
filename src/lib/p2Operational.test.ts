import { describe, expect, it } from "vitest";
import { escapeCsvCell, toCsv } from "@/lib/csv";
import { parseCSV } from "@/lib/resourceImport";
import { calculateHorizonOverallocation, calculateCapacityMetrics, calculateUtilizationByDepartment, type ForecastUser } from "@/lib/resourceForecast";

describe("P2 export and import correctness", () => {
   it("neutralizes spreadsheet formulas and preserves CSV structure", () => {
      expect(escapeCsvCell("=1+1")).toBe("'=1+1");
      expect(escapeCsvCell("+CMD")).toBe("'+CMD");
      expect(escapeCsvCell("line\r\nbreak")).toBe("line break");
      expect(toCsv(["=Header"], [["hello,world"], ['"quoted"']])).toContain("'=Header");
   });

   it("parses quoted commas, escaped quotes, multiline fields, and CRLF", () => {
      const parsed = parseCSV('name,note\r\nAda,"hello, world"\r\nBob,"line one\nline ""two"""');
      expect(parsed.rows).toEqual([
         { name: "Ada", note: "hello, world" },
         { name: "Bob", note: 'line one\nline "two"' },
      ]);
   });
});

describe("P2 horizon forecasting", () => {
   const users: ForecastUser[] = [{
      userId: 1, fullName: "Ada", roleId: 1, roleName: "Engineer", departmentId: 1, departmentName: "Engineering",
      assignments: [
         { projectId: 1, projectName: "A", allocationPercentage: 70, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" },
         { projectId: 2, projectName: "B", allocationPercentage: 50, startDate: new Date("2026-01-10"), plannedReleaseDate: new Date("2026-01-20"), actualReleaseDate: null, status: "ACTIVE" },
      ],
   }];

   it("detects a conflict that begins and ends inside the horizon", () => {
      expect(calculateHorizonOverallocation(users, new Date("2026-01-01"), new Date("2026-01-30"))).toHaveLength(1);
   });

   it("sums free capacity per person instead of netting overallocation", () => {
      const metrics = calculateCapacityMetrics([
         { ...users[0], assignments: [{ ...users[0].assignments[0], allocationPercentage: 150 }] },
         { ...users[0], userId: 2, assignments: [] },
      ], new Date("2026-01-05"));
      expect(metrics.totalAvailableCapacity).toBe(100);
      expect(calculateUtilizationByDepartment([
         { ...users[0], assignments: [{ ...users[0].assignments[0], allocationPercentage: 150 }] },
         { ...users[0], userId: 2, assignments: [] },
      ], new Date("2026-01-05"))[0].available).toBe(100);
   });
});
