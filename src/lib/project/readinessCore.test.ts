import { describe, expect, it } from "vitest";
import { evaluateOperationalReadiness } from "@/lib/project/readinessCore";

describe("F4/org-reporting-hierarchy: READY_WITH_GAPS (section 35-36)", () => {
   it("missing Development Manager is a gap, not a blocker, when the Department HOD fallback is active", () => {
      const result = evaluateOperationalReadiness({
         developmentManagerUserId: null, activeTeamLeadIds: [1], assignmentIssues: [], hasDepartmentHodFallback: true,
      });
      expect(result.state).toBe("READY_WITH_GAPS");
      expect(result.blockers).toEqual([{ code: "MISSING_DEVELOPMENT_MANAGER", message: "This project needs a Development Manager.", hasFallback: true }]);
   });

   it("missing Development Manager still blocks when there is no Department HOD fallback either", () => {
      const result = evaluateOperationalReadiness({
         developmentManagerUserId: null, activeTeamLeadIds: [1], assignmentIssues: [], hasDepartmentHodFallback: false,
      });
      expect(result.state).toBe("BLOCKED");
   });

   it("no Team Lead is a gap when the Development Manager can stand in", () => {
      const result = evaluateOperationalReadiness({ developmentManagerUserId: 9, activeTeamLeadIds: [], assignmentIssues: [] });
      expect(result.state).toBe("READY_WITH_GAPS");
      expect(result.blockers[0].hasFallback).toBe(true);
   });

   it("no Team Lead and no Development Manager, but an active Department HOD, is a gap not a blocker", () => {
      const result = evaluateOperationalReadiness({ developmentManagerUserId: null, activeTeamLeadIds: [], assignmentIssues: [], hasDepartmentHodFallback: true });
      expect(result.state).toBe("READY_WITH_GAPS");
   });

   it("an assignment missing its Team Lead is a gap when the Development Manager or HOD can stand in", () => {
      const result = evaluateOperationalReadiness({ developmentManagerUserId: 9, activeTeamLeadIds: [9], assignmentIssues: ["MISSING_TEAM_LEAD"] });
      expect(result.state).toBe("READY_WITH_GAPS");
   });

   it("too many Team Leads always blocks -- ambiguity has no fallback, even with a Department HOD configured", () => {
      const result = evaluateOperationalReadiness({
         developmentManagerUserId: 1, activeTeamLeadIds: [1, 2, 3, 4, 5, 6], assignmentIssues: [], hasDepartmentHodFallback: true,
      });
      expect(result.state).toBe("BLOCKED");
      expect(result.blockers[0]).toMatchObject({ code: "TOO_MANY_TEAM_LEADS", hasFallback: false });
   });

   it("no gaps at all is plain READY, not READY_WITH_GAPS", () => {
      const result = evaluateOperationalReadiness({ developmentManagerUserId: 9, activeTeamLeadIds: [1, 2], assignmentIssues: [] });
      expect(result.state).toBe("READY");
   });

   it("a mix of a fallback-covered gap and a hard blocker (e.g. too many leads) is BLOCKED overall, not partially ready", () => {
      const result = evaluateOperationalReadiness({
         developmentManagerUserId: null, activeTeamLeadIds: [1, 2, 3, 4, 5, 6], assignmentIssues: [], hasDepartmentHodFallback: true,
      });
      expect(result.state).toBe("BLOCKED");
      expect(result.blockers.map((b) => b.code)).toEqual(["MISSING_DEVELOPMENT_MANAGER", "TOO_MANY_TEAM_LEADS"]);
   });
});
