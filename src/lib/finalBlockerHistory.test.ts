import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { prisma } from "@/lib/prisma";
import ScoreHistoryList from "@/components/ScoreHistoryList";

describe("bounded, period-aware score history", () => {
   beforeEach(() => vi.clearAllMocks());

   it.each([
      ["WEEKLY", "2026-W38"],
      ["MONTHLY", "September 2026"],
      ["QUARTERLY", "Q3 2026"],
      ["ANNUAL", "2026 annual"],
   ])("renders a %s review without ISO-parsing its display label", async (_frequency, label) => {
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([{
         id: 1, isoWeek: "2026-W38", averagePercent: 0, status: "APPROVED", scorer: { fullName: "Manager" },
         reviewPeriod: { label, startDate: new Date("2026-09-01") },
         scoreItems: [], concerns: [], comment: null, rejectionNote: null,
      }] as never);
      const html = renderToStaticMarkup(await ScoreHistoryList({ userId: 2, monthKey: "2026-09" }));
      expect(html).toContain(label);
      expect(html).toContain("0%");
      expect(prisma.weeklyScore.findMany).toHaveBeenCalledWith(expect.objectContaining({
         take: 50,
         orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
         where: expect.objectContaining({ targetUserId: 2, OR: expect.arrayContaining([
            { reviewPeriod: { startDate: { lt: expect.any(Date) }, endDate: { gt: expect.any(Date) } } },
         ]) }),
      }));
   });

   it("orders identical labels by period start rather than display text", async () => {
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([
         {
            id: 1, isoWeek: "2026-W38", averagePercent: 80, status: "APPROVED",
            scorer: { fullName: "Manager" }, reviewPeriod: { label: "Review", startDate: new Date("2026-01-01") },
            submittedAt: new Date("2026-01-03"), scoreItems: [], concerns: [], comment: null,
         },
         {
            id: 2, isoWeek: "2026-W38", averagePercent: 90, status: "APPROVED",
            scorer: { fullName: "Manager" }, reviewPeriod: { label: "Review", startDate: new Date("2026-09-01") },
            submittedAt: new Date("2026-09-03"), scoreItems: [], concerns: [], comment: null,
         },
      ] as never);
      const html = renderToStaticMarkup(await ScoreHistoryList({ userId: 2, monthKey: "2026-09" }));
      expect(html.indexOf("90%")).toBeLessThan(html.indexOf("80%"));
   });
});
