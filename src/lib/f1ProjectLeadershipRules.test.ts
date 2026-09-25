import { describe, expect, it } from "vitest";
import {
   LeadershipRuleError,
   MAX_TEAM_LEADS_PER_PROJECT,
   assertCanAddTeamLead,
   assertCanRemoveTeamLead,
   assertProjectReady,
   evaluateProjectReadiness,
} from "@/lib/projectLeadershipRules";

describe("F1 project leadership rules", () => {
   it("accepts the 1st through 5th Team Lead and rejects the 6th", () => {
      const leads: number[] = [];
      for (let id = 1; id <= MAX_TEAM_LEADS_PER_PROJECT; id++) {
         expect(() => assertCanAddTeamLead(leads, id)).not.toThrow();
         leads.push(id);
      }
      expect(leads).toHaveLength(5);
      expect(() => assertCanAddTeamLead(leads, 6)).toThrow(/at most 5 Team Leads/);
   });

   it("rejects adding a lead who already leads the project", () => {
      expect(() => assertCanAddTeamLead([4, 9], 9)).toThrow(LeadershipRuleError);
   });

   it("keeps at least one Team Lead on an operational project", () => {
      expect(() => assertCanRemoveTeamLead([4], 4, true)).toThrow(/at least one Team Lead/);
      expect(() => assertCanRemoveTeamLead([4, 5], 4, true)).not.toThrow();
      expect(() => assertCanRemoveTeamLead([4], 4, false)).not.toThrow();
      expect(() => assertCanRemoveTeamLead([4], 8, true)).toThrow(/not an active Team Lead/);
   });

   it("requires exactly one Development Manager and 1..5 Team Leads to be ready", () => {
      expect(evaluateProjectReadiness({ developmentManagerUserId: null, activeTeamLeadIds: [1] })).toEqual({ ready: false, missing: ["a Development Manager"] });
      expect(evaluateProjectReadiness({ developmentManagerUserId: 3, activeTeamLeadIds: [] }).missing).toEqual(["at least one Team Lead"]);
      expect(evaluateProjectReadiness({ developmentManagerUserId: 3, activeTeamLeadIds: [1] }).ready).toBe(true);
      expect(evaluateProjectReadiness({ developmentManagerUserId: 3, activeTeamLeadIds: [1, 2, 3, 4, 5, 6] }).ready).toBe(false);
      expect(() => assertProjectReady({ developmentManagerUserId: null, activeTeamLeadIds: [] })).toThrow(/Development Manager and at least one Team Lead/);
   });

   it("counts a lead once even if listed twice", () => {
      expect(evaluateProjectReadiness({ developmentManagerUserId: 3, activeTeamLeadIds: [1, 1, 1, 1, 1, 1] }).ready).toBe(true);
   });
});
