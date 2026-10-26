import { describe, expect, it } from "vitest";
import { assignmentVisibleToViewer, computeProjectViewScope, type ViewerRelationship } from "@/lib/projectAccessRules";

const rel = (over: Partial<ViewerRelationship>): ViewerRelationship => ({
   userId: 100, hasOrganizationView: false, isDevelopmentManager: false, ledTeamIds: [], ...over,
});
const rows = [
   { userId: 1, projectTeamId: 5, teamLeadUserId: 11 },
   { userId: 2, projectTeamId: 6, teamLeadUserId: 12 },
   { userId: 100, projectTeamId: 6, teamLeadUserId: 12 },
   { userId: 3, projectTeamId: 5, teamLeadUserId: null },
];
const visible = (viewer: ViewerRelationship, isAssigned = false) => {
   const scope = computeProjectViewScope(viewer, isAssigned);
   return scope ? rows.filter((row) => assignmentVisibleToViewer(row, viewer, scope)).map((row) => row.userId) : null;
};

describe("F1 project visibility rules", () => {
   it("Employee sees only their own assignment", () => {
      expect(visible(rel({}), true)).toEqual([100]);
   });
   it("Team Lead sees the resources they own (plus their own row), not another lead's", () => {
      expect(visible(rel({ userId: 11, ledTeamIds: [5] }))).toEqual([1, 3]);
      expect(visible(rel({ userId: 12, ledTeamIds: [6] }))).toEqual([2, 100]);
   });
   it("Development Manager sees the whole project", () => {
      expect(visible(rel({ userId: 30, isDevelopmentManager: true }))).toEqual([1, 2, 100, 3]);
   });
   it("Management (organization view) sees the whole project without being on it", () => {
      expect(visible(rel({ hasOrganizationView: true }))).toEqual([1, 2, 100, 3]);
   });
   it("an unrelated user has no access", () => {
      expect(computeProjectViewScope(rel({}), false)).toBeNull();
   });
   it("an Employee who is also a Team Lead gets team scope, still including their own row", () => {
      const viewer = rel({ userId: 100, ledTeamIds: [5] });
      expect(computeProjectViewScope(viewer, true)).toEqual({ fullProject: false, teamScope: true, selfOnly: false });
      // Row 1 belongs to team 5 but its historical snapshot names lead 11, so it stays out of scope;
      // row 3 has no snapshot (legacy) and falls back to the viewer's team.
      expect(visible(viewer, true)).toEqual([100, 3]);
   });
});
