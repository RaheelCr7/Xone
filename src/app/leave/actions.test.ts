import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: 5 })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/leave/leaveService", async (original) => ({
  ...(await original<typeof import("@/lib/leave/leaveService")>()),
  submitLeave: vi.fn(async () => ({ id: 1, approverId: 9 })),
  cancelLeave: vi.fn(async () => undefined),
  decideLeave: vi.fn(async () => undefined),
  reassignLeaveApprover: vi.fn(async () => undefined),
}));

import { cancelLeaveAction, decideLeaveAction, reassignLeaveAction, submitLeaveAction } from "./actions";
import { cancelLeave, decideLeave, LeaveError, reassignLeaveApprover, submitLeave } from "@/lib/leave/leaveService";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };

describe("leave actions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("submits a validated request, defaulting the end date and portions", async () => {
    await expect(submitLeaveAction(form({ leaveTypeId: "3", startDate: "2026-11-02", reason: " Family " }))).rejects.toThrow("REDIRECT:/leave?submitted=1");
    expect(submitLeave).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), { leaveTypeId: 3, startDate: "2026-11-02", endDate: "2026-11-02", startPortion: "FULL_DAY", endPortion: "FULL_DAY", reason: " Family " });
  });

  it("reports a missing leave type without calling the service", async () => {
    await expect(submitLeaveAction(form({ startDate: "2026-11-02" }))).rejects.toThrow(/REDIRECT:\/leave\?error=Choose%20a%20leave%20type/);
    expect(submitLeave).not.toHaveBeenCalled();
  });

  it("shows a rule violation from the service as the error", async () => {
    vi.mocked(submitLeave).mockRejectedValueOnce(new LeaveError("Not enough balance."));
    await expect(submitLeaveAction(form({ leaveTypeId: "3", startDate: "2026-11-02" }))).rejects.toThrow(/REDIRECT:\/leave\?error=Not%20enough%20balance/);
  });

  it("lets unexpected errors propagate instead of hiding them behind a redirect", async () => {
    vi.mocked(submitLeave).mockRejectedValueOnce(new Error("database down"));
    await expect(submitLeaveAction(form({ leaveTypeId: "3", startDate: "2026-11-02" }))).rejects.toThrow("database down");
  });

  it("cancels, decides and reassigns with validated ids", async () => {
    await expect(cancelLeaveAction(form({ leaveRequestId: "12" }))).rejects.toThrow("REDIRECT:/leave?cancelled=1");
    expect(cancelLeave).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), 12);
    await expect(decideLeaveAction(form({ leaveRequestId: "12", decision: "APPROVED", comment: "ok" }))).rejects.toThrow("REDIRECT:/leave/approvals?approved=1");
    expect(decideLeave).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), 12, "APPROVED", "ok");
    await expect(decideLeaveAction(form({ leaveRequestId: "12", decision: "MAYBE" }))).rejects.toThrow("REDIRECT:/leave/approvals?rejected=1");
    await expect(reassignLeaveAction(form({ leaveRequestId: "12", newApproverId: "4" }))).rejects.toThrow("REDIRECT:/leave/approvals?reassigned=1");
    expect(reassignLeaveApprover).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), 12, 4);
    await expect(reassignLeaveAction(form({ leaveRequestId: "12" }))).rejects.toThrow(/Choose%20who%20should%20approve/);
  });
});
