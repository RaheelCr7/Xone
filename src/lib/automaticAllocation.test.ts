import { describe, expect, it } from "vitest";
import { automaticShare, type SharedAssignment } from "@/lib/resource/automaticAllocation";
import { previewEqualAllocation } from "@/lib/allocationPreview";
const at = new Date("2026-12-08T12:00:00Z");
const row = (id: number, projectId = id, extra: Partial<SharedAssignment> = {}): SharedAssignment => ({ id, projectId, userId: 1, allocationPercentage: 100, startDate: new Date("2026-12-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", ...extra });
describe("automatic equal allocation", () => {
   it.each([1, 2, 3, 7, 101])("distributes exactly 100%% across %i distinct projects", count => {
      const rows = Array.from({ length: count }, (_, i) => row(i + 1));
      const shares = rows.map(r => automaticShare(r, rows, at));
      expect(shares.reduce((a, b) => Math.round((a + b) * 100) / 100, 0)).toBe(100);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(0.0100001);
   });
   it("splits two projects 50/50 and recalculates immediately after release", () => {
      const rows = [row(1), row(2)];
      expect(rows.map(r => automaticShare(r, rows, at))).toEqual([50, 50]);
      rows[1].actualReleaseDate = at; rows[1].status = "RELEASED";
      expect(rows.map(r => automaticShare(r, rows, at))).toEqual([100, 0]);
   });
   it("counts a project once when a person has several roles or booking rows", () => {
      const rows = [row(1, 10), row(2, 10), row(3, 20)];
      expect(rows.map(r => automaticShare(r, rows, at))).toEqual([25, 25, 50]);
   });
   it("does not reduce today's share for a future assignment, and respects end boundaries", () => {
      const future = new Date("2026-12-10");
      const rows = [row(1), row(2, 2, { startDate: future, plannedReleaseDate: new Date("2026-12-12"), status: "PLANNED" })];
      expect(automaticShare(rows[0], rows, at)).toBe(100);
      expect(automaticShare(rows[0], rows, future)).toBe(50);
      expect(automaticShare(rows[0], rows, new Date("2026-12-12"))).toBe(100);
   });
   it("ignores cancelled bookings, other employees and former manual values", () => {
      const rows = [row(1, 1, { allocationPercentage: 20 }), row(2, 2, { status: "CANCELLED" }), row(3, 3, { userId: 2 })];
      expect(automaticShare(rows[0], rows, at)).toBe(100);
   });
   it("previews adding, moving and removing projects with automatic shares", () => {
      const current = [{ projectId: 1, name: "A", percent: 100 }];
      const added = previewEqualAllocation(current, { mode: "assign", projectId: 2, name: "B", percent: 1 });
      expect(added.items.map(i => i.percent)).toEqual([50, 50]);
      const moved = previewEqualAllocation(added.items, { mode: "move", fromProjectId: 1, toProjectId: 3, toName: "C", percent: 1 });
      expect(moved.items.map(i => i.projectId)).toEqual([2, 3]);
      expect(previewEqualAllocation(moved.items, { mode: "release", fromProjectId: 2 }).items[0].percent).toBe(100);
   });
});

describe("automatic shares in date-based analytics", () => {
   it("weights contribution by each day's share and subtracts leave for that day", async () => {
      const { assignmentContribution } = await import("@/lib/timelineContribution");
      expect(assignmentContribution({ startOff: 0, endOff: 4, percent: 50, dailyShares: [50, 50, 100, 100] }, [{ startOff: 2, endOff: 3 }], [0, 1, 2, 3], 4)).toMatchObject({ workingDays: 4, leaveDays: 1, plannedDays: 3, contributionDays: 2 });
   });
   it("keeps horizon utilization at 100% as a second project starts", async () => {
      const { calculateCapacityMetrics, calculateUtilizationByProject } = await import("@/lib/resource/resourceForecast");
      const user = { userId: 1, fullName: "Resource", roleId: null, roleName: null, departmentId: null, departmentName: null, automaticSharing: true, assignments: [row(1), row(2, 2, { startDate: new Date("2026-12-10"), status: "PLANNED" })].map(a => ({ ...a, projectName: String(a.projectId) })) };
      expect(calculateCapacityMetrics([user], new Date("2026-12-11"))).toMatchObject({ fullyAllocated: 1, overallocated: 0, totalAllocatedCapacity: 100 });
      expect(calculateUtilizationByProject([user], new Date("2026-12-11")).map(p => p.totalAllocation)).toEqual([50, 50]);
   });
});
