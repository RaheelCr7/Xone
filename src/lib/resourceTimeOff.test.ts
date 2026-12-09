import { describe, expect, it, vi } from "vitest";
import type { UserWithRole } from "@/lib/auth";
import { authorizeLeaveTargets } from "@/lib/leave/visibility";
import { listApprovedLeave } from "@/lib/leave/availability";
import { getResourceTimeOff, getResourceTimeOffContext } from "@/lib/resource/resourceTimeOff";

vi.mock("@/lib/leave/visibility", () => ({ authorizeLeaveTargets: vi.fn() }));
vi.mock("@/lib/leave/availability", () => ({ listApprovedLeave: vi.fn() }));

describe("resource time-off privacy", () => {
   it("queries only authorized targets and exposes dates/portions without private leave fields", async () => {
      const date = new Date("2026-12-10T00:00:00Z");
      vi.mocked(authorizeLeaveTargets).mockResolvedValue([2]);
      vi.mocked(listApprovedLeave).mockResolvedValue([{
         leaveRequestId: 5, userId: 2, leaveType: "Private type", startDate: date, endDate: date,
         startPortion: "SECOND_HALF", endPortion: "FULL_DAY",
      }]);
      const actor = { id: 1 } as UserWithRole;
      const result = await getResourceTimeOff(actor, [2, 3], date, date);
      expect(listApprovedLeave).toHaveBeenCalledWith([2], date, date);
      expect(result[0]).toEqual({ id: 5, userId: 2, startDate: "2026-12-10", endDate: "2026-12-10", label: "Dec 10, 2026 (second half)", startHalf: 0.5, endHalf: 1 });
      expect(JSON.stringify(result)).not.toContain("Private type");
   });

   it("does not query leave when no target is authorized", async () => {
      vi.mocked(authorizeLeaveTargets).mockResolvedValue([]);
      vi.mocked(listApprovedLeave).mockClear();
      expect(await getResourceTimeOff({ id: 1 } as UserWithRole, [2], new Date(), new Date())).toEqual([]);
      expect(listApprovedLeave).not.toHaveBeenCalled();
   });

   it("distinguishes visible people with no leave from people whose leave is not visible", async () => {
      vi.mocked(authorizeLeaveTargets).mockResolvedValue([2]);
      vi.mocked(listApprovedLeave).mockResolvedValue([]);
      const result = await getResourceTimeOffContext({ id: 1 } as UserWithRole, [2, 3], new Date(), new Date());
      expect(result).toEqual({ spans: [], authorizedUserIds: [2] });
   });
});
