import { describe, expect, it } from "vitest";
import { classifyAssignmentOwnership, evaluateOperationalReadiness } from "@/lib/project/readinessCore";
import { summarize, type Finding } from "@/lib/reconcile/v1Reconcile";

const lead = (over: Partial<{ userId: number; isActive: boolean; leadsProject: boolean }> = {}) => ({ userId: 1, isActive: true, leadsProject: true, ...over });

describe("F4 assignment ownership classification", () => {
   it("valid, missing, inactive and not-on-project Team Leads are told apart", () => {
      expect(classifyAssignmentOwnership({ responsibleTeamLead: lead() })).toBeNull();
      expect(classifyAssignmentOwnership({ responsibleTeamLead: null })).toBe("MISSING_TEAM_LEAD");
      expect(classifyAssignmentOwnership({ responsibleTeamLead: lead({ isActive: false }) })).toBe("TEAM_LEAD_INACTIVE");
      expect(classifyAssignmentOwnership({ responsibleTeamLead: lead({ leadsProject: false }) })).toBe("TEAM_LEAD_NOT_ON_PROJECT");
   });
});

describe("F4 project readiness", () => {
   it("is READY only with a Development Manager, 1..5 Team Leads and no ownership problems", () => {
      expect(evaluateOperationalReadiness({ developmentManagerUserId: 9, activeTeamLeadIds: [1, 2], assignmentIssues: [] })).toMatchObject({ state: "READY", blockers: [] });
   });

   it("reports every blocker separately, with exact remediation wording", () => {
      const result = evaluateOperationalReadiness({ developmentManagerUserId: null, activeTeamLeadIds: [], assignmentIssues: ["MISSING_TEAM_LEAD", "MISSING_TEAM_LEAD", "TEAM_LEAD_INACTIVE"] });
      expect(result.state).toBe("BLOCKED");
      expect(result.blockers.map((b) => b.code)).toEqual(["MISSING_DEVELOPMENT_MANAGER", "NO_TEAM_LEAD", "ASSIGNMENT_MISSING_TEAM_LEAD", "ASSIGNMENT_INVALID_TEAM_LEAD"]);
      expect(result.missingTeamLeadAssignments).toBe(2);
      expect(result.invalidTeamLeadAssignments).toBe(1);
      expect(result.blockers[2].message).toBe("2 assignments need a responsible Team Lead before scoring can begin.");
   });

   it("blocks more than five Team Leads and singular wording is correct", () => {
      expect(evaluateOperationalReadiness({ developmentManagerUserId: 1, activeTeamLeadIds: [1, 2, 3, 4, 5, 6], assignmentIssues: [] }).blockers[0].code).toBe("TOO_MANY_TEAM_LEADS");
      expect(evaluateOperationalReadiness({ developmentManagerUserId: 1, activeTeamLeadIds: [1], assignmentIssues: ["MISSING_TEAM_LEAD"] }).blockers[0].message).toBe("1 assignment needs a responsible Team Lead before scoring can begin.");
   });

   it("never invents a Team Lead: readiness is purely a report", () => {
      const before = { developmentManagerUserId: 1, activeTeamLeadIds: [7], assignmentIssues: ["MISSING_TEAM_LEAD" as const] };
      const snapshot = JSON.stringify(before);
      evaluateOperationalReadiness(before);
      expect(JSON.stringify(before)).toBe(snapshot);
   });
});

describe("F4 reconciliation summary", () => {
   it("counts findings by level", () => {
      const findings: Finding[] = [{ level: "PASS", area: "a", message: "" }, { level: "BLOCKER", area: "b", message: "" }, { level: "WARNING", area: "c", message: "" }, { level: "BLOCKER", area: "d", message: "" }];
      expect(summarize(findings)).toEqual({ pass: 1, warning: 1, blocker: 2 });
   });
});
