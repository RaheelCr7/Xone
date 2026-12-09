import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

beforeEach(() => { vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_SCORING_ENABLED", "false"); });
afterEach(() => { vi.unstubAllEnvs(); });
it("hides scoring routes while preserving projects, team hierarchy and leave approvals", async () => {
   const { SCORING_ENABLED, isScoringPath } = await import("@/lib/features");
   expect(SCORING_ENABLED).toBe(false);
   for (const path of ["/me", "/team/12", "/performance/360/1", "/approvals", "/admin/kpis?role=1", "/analytics", "/reports/csv"]) expect(isScoringPath(path)).toBe(true);
   for (const path of ["/resources/my-team", "/resources/my-projects", "/leave/approvals", "/admin/roles"]) expect(isScoringPath(path)).toBe(false);
   const { proxy } = await import("@/proxy");
   expect(proxy(new NextRequest("http://localhost/performance/scores", { method: "POST" })).headers.get("location")).toBe("http://localhost/home");
   expect(proxy(new NextRequest("http://localhost/leave/approvals", { headers: { cookie: "session=test" } })).headers.get("location")).toBeNull();
});
it("stops performance reads, score notifications and reminders without deleting records", async () => {
   const { prisma } = await import("@/lib/prisma");
   const { getPerformanceSummary } = await import("@/lib/performance/public");
   expect(await getPerformanceSummary(1)).toBeNull();
   expect(prisma.weeklyScore.findMany).not.toHaveBeenCalled();
   const { notify } = await import("@/lib/email");
   await notify("SCORE_APPROVED", { userId: 1, to: null, subject: "Score", text: "Hidden" });
   expect(prisma.notification.upsert).not.toHaveBeenCalled();
   const { sendReminders } = await import("@/lib/reminders");
   expect(await sendReminders()).toEqual({ unscoredTeamReminders: 0, staleApprovalReminders: 0, staleConcernReminders: 0 });
   expect(prisma.weeklyScore.count).not.toHaveBeenCalled();
});
it("removes dedicated scoring tools from AI and rejects direct calls", async () => {
   const { getToolDefinitions, executeAITool } = await import("@/lib/ai/toolRegistry");
   expect(getToolDefinitions().some(tool => /Scoring|Performance/.test(tool.name))).toBe(false);
   expect(getToolDefinitions().some(tool => tool.name === "getMyUpcomingLeave")).toBe(true);
   const result = await executeAITool("getMyScoringWork", {}, { user: { id: 1 } } as never);
   expect(result.error).toContain("unavailable");
});
