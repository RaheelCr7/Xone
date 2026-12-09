// These harnesses isolate leave/access rules; automatic shares have database coverage.
vi.mock("@/lib/resource/automaticAllocationServer", () => ({ withAutomaticRelations: async (value: unknown) => value }));
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth", () => ({ hasCapability: vi.fn(() => false), isSuperAdmin: vi.fn(() => false) }));
vi.mock("@/lib/authorization", () => ({ getResourceScope: vi.fn(async () => undefined) }));

const listApprovedLeave = vi.fn();
const resolveUserAvailabilities = vi.fn();
vi.mock("@/lib/leave/availability", () => ({
   listApprovedLeave: (...a: unknown[]) => listApprovedLeave(...a),
   resolveUserAvailabilities: (...a: unknown[]) => resolveUserAvailabilities(...a),
}));

import { scoreCandidatesForRequest } from "@/lib/resourceCandidateScoring";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { getLeaveOverlay } from "@/lib/leave/resourceOverlay";
import { addCalendarDays, localCalendarDay } from "@/lib/leave/leaveRules";

const m = prisma as unknown as { resourceRequest: { findUnique: ReturnType<typeof vi.fn> }; user: { findMany: ReturnType<typeof vi.fn> }; projectResourceAssignment: { findMany: ReturnType<typeof vi.fn> } };
const today = localCalendarDay();
const d = (n: number) => addCalendarDays(today, n);
const span = (userId: number) => ({ leaveRequestId: 1, userId, leaveType: "Sick", startDate: d(2), endDate: d(3), startPortion: "FULL_DAY", endPortion: "FULL_DAY" });

const candidate = (id: number) => ({ id, fullName: `U${id}`, role: { id: 1, name: "Dev" }, roleId: 1, skills: [], projectAssignments: [] });

beforeEach(() => {
   vi.clearAllMocks();
   m.resourceRequest.findUnique.mockResolvedValue({ id: 1, requiredSkills: [], project: { id: 1 }, requiredStaffRoleId: 1, requiredFromDate: d(1), requiredUntilDate: d(10), allocationPercentage: 100 });
   m.user.findMany.mockResolvedValue([candidate(1), candidate(2)]);
});

describe("F3 candidate matching: leave is a warning, not a score input", () => {
   it("exposes the conflict without changing score, order or availability", async () => {
      listApprovedLeave.mockResolvedValue([]);
      const clean = await scoreCandidatesForRequest(1);
      listApprovedLeave.mockResolvedValue([span(1)]);
      const withLeave = await scoreCandidatesForRequest(1);
      expect(withLeave.map((c) => c.score)).toEqual(clean.map((c) => c.score));
      expect(withLeave.map((c) => c.availability)).toEqual(clean.map((c) => c.availability));
      expect(withLeave.map((c) => c.userId)).toEqual(clean.map((c) => c.userId));
      expect(clean.every((c) => c.leaveConflicts.length === 0)).toBe(true);
      const conflicted = withLeave.find((c) => c.userId === 1)!;
      expect(conflicted.leaveConflicts).toHaveLength(1);
      expect(JSON.stringify(conflicted.leaveConflicts)).not.toMatch(/Sick|reason/);
      expect(withLeave.find((c) => c.userId === 2)!.leaveConflicts).toHaveLength(0);
   });

   it("looks only inside the requested window", async () => {
      listApprovedLeave.mockResolvedValue([]);
      await scoreCandidatesForRequest(1);
      expect(listApprovedLeave).toHaveBeenCalledWith([1, 2], d(1), d(10));
   });
});

describe("F3 Allocation Board: Bench and Shared stay assignment-derived", () => {
   const assignment = (projectId: number, pct: number) => ({ id: projectId, projectId, allocationPercentage: pct, startDate: d(-30), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", project: { id: projectId, name: `P${projectId}`, projectCode: `P${projectId}` } });

   it("an ON_LEAVE resource on the bench is still BENCH; an ON_LEAVE shared resource is still Shared and keeps its allocation", async () => {
      m.user.findMany.mockResolvedValue([
         { id: 1, fullName: "Bench", role: { name: "Dev" }, projectAssignments: [] },
         { id: 2, fullName: "Shared", role: { name: "Dev" }, projectAssignments: [assignment(1, 50), assignment(2, 50)] },
      ]);
      resolveUserAvailabilities.mockResolvedValue(new Map([
         [1, { userId: 1, status: "ON_LEAVE", leave: { leaveRequestId: 1 }, nextApprovedLeave: null }],
         [2, { userId: 2, status: "ON_LEAVE", leave: { leaveRequestId: 2 }, nextApprovedLeave: null }],
      ]));
      const { rows } = await getAllocationBoard();
      const bench = rows.find((row) => row.userId === 1)!;
      const shared = rows.find((row) => row.userId === 2)!;
      expect(bench).toMatchObject({ status: "BENCH", isShared: false, totalAllocation: 0, leave: { status: "ON_LEAVE" } });
      expect(shared).toMatchObject({ status: "FULLY_ALLOCATED", isShared: true, totalAllocation: 100, availableCapacity: 0, leave: { status: "ON_LEAVE" } });
   });

   it("an available resource with no leave is unaffected", async () => {
      m.user.findMany.mockResolvedValue([{ id: 3, fullName: "Free", role: null, projectAssignments: [assignment(1, 60)] }]);
      resolveUserAvailabilities.mockResolvedValue(new Map([[3, { userId: 3, status: "AVAILABLE", leave: null, nextApprovedLeave: null }]]));
      const { rows } = await getAllocationBoard();
      expect(rows[0]).toMatchObject({ status: "FULLY_ALLOCATED", availableCapacity: 0, leave: { status: "AVAILABLE", upcoming: null } });
   });
});

describe("F3 leave overlay horizon", () => {
   it("upcoming leave is shown only when it starts within the horizon", async () => {
      resolveUserAvailabilities.mockResolvedValue(new Map([
         [1, { userId: 1, status: "AVAILABLE", leave: null, nextApprovedLeave: { startDate: d(5), endDate: d(6) } }],
         [2, { userId: 2, status: "AVAILABLE", leave: null, nextApprovedLeave: { startDate: d(40), endDate: d(41) } }],
      ]));
      const overlay = await getLeaveOverlay([1, 2], 14);
      expect(overlay.get(1)!.upcoming).toEqual({ startDate: d(5), endDate: d(6) });
      expect(overlay.get(2)!.upcoming).toBeNull();
   });

   it("the overlay module never reads or writes assignments", async () => {
      resolveUserAvailabilities.mockResolvedValue(new Map());
      await getLeaveOverlay([1]);
      expect(m.projectResourceAssignment.findMany).not.toHaveBeenCalled();
   });
});
