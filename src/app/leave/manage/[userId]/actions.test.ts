import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: 1 })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/leave/leaveService", async (original) => ({
   ...(await original<typeof import("@/lib/leave/leaveService")>()),
   recordLeaveForUser: vi.fn(async () => ({ id: 77 })),
   cancelLeave: vi.fn(async () => undefined),
}));

import { cancelManagedLeaveAction, recordLeaveAction } from "./actions";
import { cancelLeave, LeaveError, recordLeaveForUser } from "@/lib/leave/leaveService";
import { revalidatePath } from "next/cache";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };

describe("manage leave actions", () => {
   beforeEach(() => vi.clearAllMocks());

   it("records approved leave for the chosen person and returns to their leave page", async () => {
      await expect(recordLeaveAction(form({ userId: "10", leaveTypeId: "6", startDate: "2026-11-02", endDate: "2027-04-30", note: "HR confirmed" }))).rejects.toThrow("REDIRECT:/leave/manage/10?recorded=1");
      expect(recordLeaveForUser).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), { userId: 10, leaveTypeId: 6, startDate: "2026-11-02", endDate: "2027-04-30", startPortion: "FULL_DAY", endPortion: "FULL_DAY", reason: "HR confirmed" });
      expect(revalidatePath).toHaveBeenCalledWith("/leave/manage/10");
      expect(revalidatePath).toHaveBeenCalledWith("/resources");
   });

   it("defaults a missing end date to the start date", async () => {
      await expect(recordLeaveAction(form({ userId: "10", leaveTypeId: "6", startDate: "2026-11-02", startPortion: "FIRST_HALF" }))).rejects.toThrow("recorded=1");
      expect(recordLeaveForUser).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ endDate: "2026-11-02", startPortion: "FIRST_HALF" }));
   });

   it("reports a missing leave type without calling the service", async () => {
      await expect(recordLeaveAction(form({ userId: "10", startDate: "2026-11-02" }))).rejects.toThrow(/REDIRECT:\/leave\/manage\/10\?error=Choose%20a%20leave%20type/);
      expect(recordLeaveForUser).not.toHaveBeenCalled();
   });

   it("shows a rule violation from the service as the error and lets other errors propagate", async () => {
      vi.mocked(recordLeaveForUser).mockRejectedValueOnce(new LeaveError("Outside visibility."));
      await expect(recordLeaveAction(form({ userId: "10", leaveTypeId: "6", startDate: "2026-11-02" }))).rejects.toThrow(/error=Outside%20visibility/);
      vi.mocked(recordLeaveForUser).mockRejectedValueOnce(new Error("database down"));
      await expect(recordLeaveAction(form({ userId: "10", leaveTypeId: "6", startDate: "2026-11-02" }))).rejects.toThrow("database down");
   });

   it("falls back to the team calendar when the person id is unusable", async () => {
      await expect(recordLeaveAction(form({ leaveTypeId: "6", startDate: "2026-11-02" }))).rejects.toThrow(/REDIRECT:\/leave\/team\?error=/);
   });

   it("cancels a request by id for the person's page", async () => {
      await expect(cancelManagedLeaveAction(form({ userId: "10", leaveRequestId: "77" }))).rejects.toThrow("REDIRECT:/leave/manage/10?cancelled=1");
      expect(cancelLeave).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 77);
      await expect(cancelManagedLeaveAction(form({ userId: "10" }))).rejects.toThrow(/could%20not%20be%20found/);
   });
});
