import { expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getMyReportingTeam } from "./myTeam";

it("walks every reporting level, limits each query to the last level, and stops cycles", async () => {
   vi.mocked(prisma.user.findMany)
      .mockResolvedValueOnce([{ id: 2, reportsToId: 1 }] as never)
      .mockResolvedValueOnce([{ id: 3, reportsToId: 2 }] as never)
      .mockResolvedValueOnce([{ id: 1, reportsToId: 3 }] as never);
   expect((await getMyReportingTeam(1)).map(person => person.id)).toEqual([2, 3]);
   expect(vi.mocked(prisma.user.findMany).mock.calls.map(call => call[0]?.where)).toEqual([1, 2, 3].map(id => ({ reportsToId: { in: [id] }, isActive: true, isSuspended: false })));
});
