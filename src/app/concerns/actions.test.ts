import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

const actor = { id: 5, fullName: "Ayesha", reportsToId: 2, role: { isTopOfHierarchy: false } };
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => actor) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auditLog", () => ({ logAudit: vi.fn(async () => undefined) }));

import { raiseConcernAction, resolveConcernAction } from "./actions";
import { notify } from "@/lib/email";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const score = { id: 40, targetUserId: 5, averagePercent: 72.4, isoWeek: "2026-W40", reviewPeriod: { label: "October" } };

describe("concerns actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue(score as never);
    vi.mocked(prisma.concern.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.concern.create).mockResolvedValue({ id: 1 } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, email: "mgr@example.com" } as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 1, email: "head@example.com" }] as never);
  });

  it("raises a concern about the person's own score and notifies the manager and the top of the hierarchy", async () => {
    await expect(raiseConcernAction(form({ weeklyScoreId: "40", note: "Please review" }))).rejects.toThrow("REDIRECT:/concerns?raised=1");
    expect(prisma.concern.create).toHaveBeenCalledWith({ data: { weeklyScoreId: 40, raisedById: 5, note: "Please review" } });
    const recipients = vi.mocked(notify).mock.calls.map(([, payload]) => payload.userId).sort();
    expect(recipients).toEqual([1, 2]);
  });

  it("refuses someone else's score, an empty note and a duplicate open request", async () => {
    await expect(raiseConcernAction(form({ weeklyScoreId: "40", note: " " }))).rejects.toThrow(/Explain%20what/);
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValueOnce({ ...score, targetUserId: 6 } as never);
    await expect(raiseConcernAction(form({ weeklyScoreId: "40", note: "x" }))).rejects.toThrow(/your%20own%20score/);
    vi.mocked(prisma.concern.findFirst).mockResolvedValueOnce({ id: 9 } as never);
    await expect(raiseConcernAction(form({ weeklyScoreId: "40", note: "x" }))).rejects.toThrow(/already%20have%20an%20open/);
    expect(prisma.concern.create).not.toHaveBeenCalled();
  });

  it("lets only the manager or the top of the hierarchy resolve", async () => {
    vi.mocked(prisma.concern.findUnique).mockResolvedValue({ id: 9, status: "OPEN", raisedById: 7, raisedBy: { reportsToId: 3, email: null } } as never);
    await expect(resolveConcernAction(form({ concernId: "9" }))).rejects.toThrow(/not%20authorized/);
    expect(prisma.concern.update).not.toHaveBeenCalled();

    vi.mocked(prisma.concern.findUnique).mockResolvedValue({ id: 9, status: "OPEN", raisedById: 7, raisedBy: { reportsToId: 5, email: null } } as never);
    await expect(resolveConcernAction(form({ concernId: "9", resolutionNote: "Adjusted" }))).rejects.toThrow("REDIRECT:/concerns?resolved=1");
    expect(prisma.concern.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 9 }, data: expect.objectContaining({ status: "RESOLVED", resolvedById: 5, resolutionNote: "Adjusted" }) }));
    expect(notify).toHaveBeenCalledWith("CONCERN_RESOLVED", expect.objectContaining({ userId: 7 }));
  });
});
