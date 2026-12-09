import { expect, it } from "vitest";
import { planStaffRoleAlignment } from "./staffRoleCatalogue";

it("uses current titles, keeps shared roles unrestricted, and preserves unused historical roles", () => {
   const roles = [
      { id: 1, name: "Tech Lead", departmentId: 11, hierarchyOrder: null },
      { id: 2, name: "Team Lead", departmentId: 11, hierarchyOrder: null },
      { id: 3, name: "Dev Manager", departmentId: null, hierarchyOrder: null },
   ];
   expect(planStaffRoleAlignment(roles, [{ roleId: 1, departmentId: 11 }, { roleId: 1, departmentId: 8 }, { roleId: 3, departmentId: 11 }])).toEqual([
      { id: 1, name: "Tech Lead", before: { departmentId: 11, hierarchyOrder: null }, after: { departmentId: null, hierarchyOrder: 5 } },
      { id: 3, name: "Dev Manager", before: { departmentId: null, hierarchyOrder: null }, after: { departmentId: 11, hierarchyOrder: 4 } },
   ]);
});
it("keeps the engineering titles in hierarchy order and is idempotent", () => {
   const names = ["Head of Architecture & Delivery", "Dev Manager", "Tech Lead", "Senior Software Engineer", "Software Engineer", "Associate Software Engineer"];
   const roles = names.map((name, id) => ({ id, name, departmentId: 11, hierarchyOrder: null }));
   const people = roles.map(role => ({ roleId: role.id, departmentId: 11 }));
   const plan = planStaffRoleAlignment(roles, people);
   expect(plan.map(change => change.after.hierarchyOrder)).toEqual([3, 4, 5, 6, 7, 8]);
   expect(planStaffRoleAlignment(roles.map(role => ({ ...role, ...plan.find(change => change.id === role.id)!.after })), people)).toEqual([]);
});
