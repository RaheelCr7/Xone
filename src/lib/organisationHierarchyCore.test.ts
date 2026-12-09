import { describe, expect, it } from "vitest";
import { hierarchyMatches, organisationForest, reportingDescendants, validateReportingParent, type OrganisationPerson } from "@/lib/organisationHierarchyCore";

const person = (id: number, reportsToId: number | null, changes: Partial<OrganisationPerson> = {}): OrganisationPerson => ({ id, name: `Person ${id}`, reportsToId, title: "Engineer", roleId: 1, roleName: "Engineer", topLevel: false, departmentId: 1, active: true, suspended: false, systemAdmin: false, ...changes });
describe("organisation hierarchy", () => {
   it("builds every reporting level and excludes system administrator accounts", () => {
      const forest = organisationForest([person(99, null, { systemAdmin: true }), person(1, null, { topLevel: true }), person(2, 1), person(3, 2), person(4, 3)]);
      expect(forest).toHaveLength(1);
      expect(forest[0].children[0].children[0].children[0].person.id).toBe(4);
   });
   it("blocks self reporting and cycles through inactive employees", () => {
      const people = [person(1, null), person(2, 1, { active: false }), person(3, 2)];
      expect(() => validateReportingParent(people, 1, 1)).toThrow("circular");
      expect(() => validateReportingParent(people, 1, 3)).toThrow("circular");
      expect(() => validateReportingParent(people, 3, 1)).not.toThrow();
      expect([...reportingDescendants(people, 1)]).toEqual([1, 2, 3]);
   });
   it("shows corrupt cycles once and flags them instead of hiding people", () => {
      const forest = organisationForest([person(1, 2), person(2, 1), person(3, 2)]);
      expect(forest.map((node) => node.person.id)).toEqual([1, 2]);
      expect(forest[1].children[0].person.id).toBe(3);
      expect(forest.every((node) => node.issues.includes("Circular reporting line"))).toBe(true);
   });
   it("retains managers from other departments as filter context", () => {
      const result = hierarchyMatches([person(1, null, { topLevel: true }), person(2, 1, { departmentId: 2, name: "Analyst" }), person(3, 2, { active: false })], "Analyst", "2", false);
      expect([...result.matches]).toEqual([2]);
      expect([...result.visible]).toEqual([2, 1]);
   });
   it("flags missing employee roles, departments and managers", () => {
      const node = organisationForest([person(1, null, { roleId: null, departmentId: null })])[0];
      expect(node.issues).toEqual(["Employee role missing", "Department missing", "Manager missing"]);
   });
});
