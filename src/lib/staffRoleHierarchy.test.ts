import { describe, expect, it } from "vitest";
import { parseHierarchyOrder, PROJECT_DELIVERY_ROLES, sortStaffRoles } from "@/lib/staffRoleHierarchy";

describe("department staff-role hierarchy", () => {
   it("shows the requested delivery hierarchy ahead of existing unranked roles", () => {
      const roles = PROJECT_DELIVERY_ROLES.map((name, index) => ({ name, departmentId: 1, hierarchyOrder: index + 1 }));
      const input = [{ name: "Developer", departmentId: 1, hierarchyOrder: null }, ...roles.toReversed(), { name: "Team Lead", departmentId: 1, hierarchyOrder: null }];
      expect(sortStaffRoles(input).map((role) => role.name)).toEqual([...PROJECT_DELIVERY_ROLES, "Developer", "Team Lead"]);
      expect(input[0].name).toBe("Developer");
   });
   it("keeps department hierarchies separate and puts roles without a department last", () => {
      const sorted = sortStaffRoles([{ name: "No department", departmentId: null, hierarchyOrder: 1 }, { name: "Quality head", departmentId: 2, hierarchyOrder: 1 }, { name: "Delivery junior", departmentId: 1, hierarchyOrder: 5 }, { name: "Delivery chief", departmentId: 1, hierarchyOrder: 1 }]);
      expect(sorted.map((role) => role.name)).toEqual(["Delivery chief", "Delivery junior", "Quality head", "No department"]);
   });
   it.each(["0", "-1", "1.5", "101", "wrong"])("rejects invalid hierarchy order %s", (raw) => {
      expect(() => parseHierarchyOrder(raw)).toThrow("between 1 and 100");
   });
   it("accepts valid positions and unranked roles", () => {
      expect(parseHierarchyOrder("1")).toBe(1);
      expect(parseHierarchyOrder("100")).toBe(100);
      expect(parseHierarchyOrder("")).toBeNull();
      expect(parseHierarchyOrder(null)).toBeNull();
   });
});
