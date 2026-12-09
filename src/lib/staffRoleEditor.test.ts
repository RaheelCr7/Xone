// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import RolesManager, { type RoleRow } from "@/components/RolesManager";
let container: HTMLDivElement;
let root: Root;
const roles: RoleRow[] = [
   { id: 1, name: "Tech Lead", departmentId: null, isTopOfHierarchy: false, warningPolicyApplies: false, notificationsEnabled: true, users: 1, kpis: 0, capabilities: ["canViewProjects"] },
   { id: 2, name: "Engineer", departmentId: null, isTopOfHierarchy: false, warningPolicyApplies: false, notificationsEnabled: true, users: 1, kpis: 0 },
];
beforeEach(async () => {
   vi.stubEnv("NEXT_PUBLIC_SCORING_ENABLED", "false");
   Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
   container = document.createElement("div"); document.body.append(container); root = createRoot(container);
   await act(async () => root.render(createElement(RolesManager, { roles, departments: [], initialRoleId: 1, startAdding: false, saved: false, createAction: vi.fn(), updateAction: vi.fn(), deleteAction: vi.fn() })));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllEnvs(); });
it("edits permissions directly on an employee role without a department or separate admin-role picker", () => {
   expect(container.querySelector('input[name="canViewProjects"]')?.getAttribute("type")).toBe("checkbox");
   expect((container.querySelector('input[name="canViewProjects"]') as HTMLInputElement).checked).toBe(true);
   expect(container.querySelector('[name="adminRoleId"]')).toBeNull();
   expect(container.querySelector('[name="departmentId"]')).toBeNull();
   expect(container.querySelector('[name="canManageAdminRoles"]')).toBeNull();
});
it("offers a different existing employee role before deleting assigned staff", async () => {
   const button = [...container.querySelectorAll('button')].find(button => button.textContent === "Delete role")!;
   await act(async () => button.click());
   const replacement = container.querySelector('select[name="replacementRoleId"]') as HTMLSelectElement;
   expect(replacement.required).toBe(true);
   expect([...replacement.options].map(option => option.value)).toEqual(["", "2"]);
   expect(replacement.closest('form')?.querySelector('[name="roleId"]')?.getAttribute('value')).toBe("1");
});
