import { describe, expect, it } from "vitest";
import { projectTeamHierarchy } from "./teamHierarchy";
import type { ProjectView } from "@/lib/projectAccess";

const now = new Date("2026-12-08T12:00:00Z");
const view = (over: Partial<ProjectView> = {}): ProjectView => ({
   scope: { fullProject: true, teamScope: false, selfOnly: false }, peopleCount: 0, people: [],
   project: { id: 1, name: "Atlas", projectCode: "ATL", status: "ACTIVE", clientName: null, startDate: null, expectedEndDate: null },
   developmentManager: { id: 1, fullName: "Manager" }, deliveryManager: null, projectManager: null,
   teamLeads: [{ teamId: 4, userId: 2, fullName: "Head One" }, { teamId: 5, userId: 3, fullName: "Head Two" }], assignments: [], ...over,
});
const assignment = (userId: number, lead: number | null, over = {}) => ({ assignmentId: userId, userId, fullName: `Employee ${userId}`, roleName: "Engineer", projectRole: "Resource", teamLeadUserId: lead, teamLeadName: lead ? `Head ${lead}` : null, allocationPercentage: 50, startDate: new Date("2026-12-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", isShared: true, isFuture: false, continuesTo: null, ...over });

describe("project team hierarchy", () => {
   it("groups resources beneath their Head and retains empty teams", () => {
      const result = projectTeamHierarchy(view({ assignments: [assignment(4, 2), assignment(5, 2), assignment(1, null), assignment(2, null)] }), now);
      expect(result.map(group => [group.leadId, group.members.map(member => member.userId)])).toEqual([[2, [4, 5]], [3, []]]);
   });
   it("excludes released, expired and cancelled rows, keeps upcoming people and marks unassigned resources", () => {
      const result = projectTeamHierarchy(view({ assignments: [
         assignment(4, 2, { status: "RELEASED", actualReleaseDate: new Date("2026-12-07") }),
         assignment(5, 2, { plannedReleaseDate: new Date("2026-12-07") }),
         assignment(6, 2, { status: "CANCELLED" }),
         assignment(7, 2, { status: "PLANNED", startDate: new Date("2026-12-10") }),
         assignment(8, null), assignment(8, null),
      ] }), now);
      expect(result[0].members).toMatchObject([{ userId: 7, upcoming: true }]);
      expect(result.find(group => group.leadId === null)?.members).toHaveLength(1);
   });
   it("does not expose a team to a self-only viewer", () => {
      expect(projectTeamHierarchy(view({ scope: { fullProject: false, teamScope: false, selfOnly: true }, assignments: [assignment(4, 2)] }), now)).toEqual([]);
   });
});
