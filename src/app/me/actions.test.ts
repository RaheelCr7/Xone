import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: 5 })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { acknowledgeScoreAction } from "./actions";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const tx = { weeklyScore: { updateMany: vi.fn(async () => ({ count: 1 })) }, auditLog: { create: vi.fn(async () => ({ id: 1 })) } };

describe("acknowledgeScoreAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
  });

  it("acknowledges the person's own approved score once, with an audit row", async () => {
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue({ id: 40, targetUserId: 5, status: "APPROVED" } as never);
    await expect(acknowledgeScoreAction(form({ weeklyScoreId: "40", employeeComment: " Thanks " }))).rejects.toThrow("REDIRECT:/me");
    expect(tx.weeklyScore.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 40, targetUserId: 5, acknowledgedAt: null }), data: expect.objectContaining({ employeeComment: "Thanks" }) }));
    expect(tx.auditLog.create).toHaveBeenCalledOnce();
  });

  it("refuses someone else's score or one that is not approved", async () => {
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValueOnce({ id: 40, targetUserId: 6, status: "APPROVED" } as never);
    await expect(acknowledgeScoreAction(form({ weeklyScoreId: "40" }))).rejects.toThrow(/can't%20be%20acknowledged/);
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValueOnce({ id: 40, targetUserId: 5, status: "PENDING" } as never);
    await expect(acknowledgeScoreAction(form({ weeklyScoreId: "40" }))).rejects.toThrow(/can't%20be%20acknowledged/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("reports a race where the score was acknowledged or changed meanwhile", async () => {
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue({ id: 40, targetUserId: 5, status: "APPROVED" } as never);
    tx.weeklyScore.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(acknowledgeScoreAction(form({ weeklyScoreId: "40" }))).rejects.toThrow(/already%20acknowledged%20or%20changed/);
  });
});
