import { describe, expect, it } from "vitest";
import { matchQuickQuestion } from "@/lib/ai/quickAnswers";

const answer = (question: string, result: unknown) => matchQuickQuestion(question)!.format(result);

describe("quick answers", () => {
   it("match only the common exact phrasings and route to the right authorized tool", () => {
      expect(matchQuickQuestion("Who is on Bench?")?.tool).toBe("getBenchResources");
      expect(matchQuickQuestion("who is on the bench")?.tool).toBe("getBenchResources");
      expect(matchQuickQuestion("Who is on leave today?")?.tool).toBe("getLeaveToday");
      expect(matchQuickQuestion("Who is shared across projects?")?.tool).toBe("getSharedResources");
      expect(matchQuickQuestion("What requires my attention?")?.tool).toBe("getMyAttention");
      expect(matchQuickQuestion("What is my current Performance score?")?.tool).toBe("getMyPerformance");
      expect(matchQuickQuestion("Which projects are missing leadership setup?")?.tool).toBe("getProjectLeadershipReadiness");
      expect(matchQuickQuestion("Which reviews are waiting for my scoring?")?.tool).toBe("getMyScoringWork");
   });

   it("anything with extra words, names or a different question goes to the model", () => {
      for (const q of ["Who is on leave today in Artea?", "Why is Ben on leave today?", "Who is on bench with Java skills?", "Tell me about the bench and the forecast", "x".repeat(200)]) expect(matchQuickQuestion(q)).toBeNull();
   });

   it("formats empty results truthfully and never as an error", () => {
      expect(answer("who is on leave today", [])).toBe("No one is on leave today.");
      expect(answer("who is shared across projects", [])).toBe("Nobody is shared across projects right now.");
      expect(answer("who is on bench", [])).toBe("Nobody is on the bench right now.");
      expect(answer("which projects are missing leadership setup", [])).toBe("Every active project has its leadership in place.");
      expect(answer("what requires my attention", { items: [], unavailableModules: [] })).toBe("Nothing needs your attention right now.");
   });

   it("lists at most 10 people, links each to a page and says how many more", () => {
      const bench = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, fullName: `Person ${i + 1}`, skills: "Java" }));
      const text = answer("who is on bench", bench);
      expect(text).toContain("25 people are on the bench today");
      expect(text.match(/^- /gm)).toHaveLength(10);
      expect(text).toContain("[Person 1](/resources/1)");
      expect(text).toContain("and 15 more — [Open the Bench](/resources/bench)");
   });

   it("a zero score is reported as 0%, and no score is said plainly", () => {
      expect(answer("what is my score", { currentScore: "0%", approvedScoresOnRecord: 1 })).toContain("**0%**");
      expect(answer("what is my score", { currentScore: "No approved score yet" })).toBe("You don't have an approved score yet.");
   });

   it("an incomplete attention list says so instead of implying all clear", () => {
      expect(answer("what requires my attention", { items: [], unavailableModules: ["resource"] })).toMatch(/couldn't be loaded/);
   });

   it("never prints a leave reason or type (the tool does not provide them, and the formatter only prints dates)", () => {
      const text = answer("who is on leave today", [{ userId: 1, fullName: "Ben", when: "Sep 28, 2026", reason: "PRIVATE", leaveType: "Sick" }]);
      expect(text).toContain("Ben");
      expect(text).not.toMatch(/PRIVATE|Sick/);
   });
});
