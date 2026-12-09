import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { requireCapability, hasCapability, type UserWithRole } from "@/lib/auth";
import { assignStaffRoleAction, createRoleAction, deleteRoleAction, updateRoleAction } from "@/app/admin/roles/actions";
import { createAdminRoleAction } from "@/app/admin/admin-roles/actions";
import { canAssignStaffRole } from "@/lib/staffRoleAccess";

vi.mock("@/lib/auth", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/auth")>(), requireCapability: vi.fn(async () => ({ id: 1, isSuperAdmin: true })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(decodeURIComponent(url)); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
function form(fields: Record<string, string | string[]>) {
   const result = new FormData();
   for (const [key, values] of Object.entries(fields)) for (const value of Array.isArray(values) ? values : [values]) result.append(key, value);
   return result;
}
beforeEach(() => {
   vi.clearAllMocks();
   vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)) as never);
   vi.mocked(prisma.role.findUnique).mockImplementation((async ({ where }: { where: { id: number } }) => ({ id: where.id, name: `Role ${where.id}`, canViewProjects: true, isTopOfHierarchy: false })) as never);
   vi.mocked(prisma.user.count).mockReset().mockResolvedValue(0);
   vi.mocked(prisma.kpiTemplate.count).mockResolvedValue(0);
   vi.mocked(prisma.weeklyScore.count).mockResolvedValue(0);
   vi.mocked(prisma.resourceRequest.count).mockResolvedValue(0);
});
it("authorizes using staff permissions and ignores legacy admin-role permissions", () => {
   const actor = { isSuperAdmin: false, role: { canViewProjects: true }, adminRole: { canManageUsers: true } } as unknown as UserWithRole;
   expect(hasCapability(actor, "canViewProjects")).toBe(true);
   expect(hasCapability(actor, "canManageUsers")).toBe(false);
   expect(hasCapability({ ...actor, role: null }, "canManageUsers")).toBe(false);
});
it("keeps Super Admin access and maps the retired role-management permission to employee roles", () => {
   expect(hasCapability({ isSuperAdmin: true } as UserWithRole, "canManageUsers")).toBe(true);
   expect(hasCapability({ isSuperAdmin: false, role: { canManageStaffRoles: true } } as UserWithRole, "canManageAdminRoles")).toBe(true);
});
it("creates an employee role with permissions and no department restriction", async () => {
   vi.mocked(prisma.role.create).mockResolvedValue({ id: 3, name: "Portfolio Viewer" } as never);
   await expect(createRoleAction(form({ name: "Portfolio Viewer", permissionsIncluded: "on", canViewProjects: "on", departmentId: "11" }))).rejects.toThrow("role=3");
   expect(requireCapability).toHaveBeenCalledWith("canManageStaffRoles");
   expect(prisma.role.create).toHaveBeenCalledWith({ data: expect.objectContaining({ name: "Portfolio Viewer", canViewProjects: true, canManageUsers: false, departmentId: null }) });
});
it("edits staff-role permissions and refreshes inherited access for its employees", async () => {
   vi.mocked(prisma.role.update).mockResolvedValue({ id: 2, name: "Coordinator", canAssignResources: true } as never);
   await expect(updateRoleAction(form({ roleId: "2", name: "Coordinator", permissionsIncluded: "on", canAssignResources: "on" }))).rejects.toThrow("saved=1");
   expect(prisma.role.update).toHaveBeenCalledWith({ where: { id: 2 }, data: expect.objectContaining({ name: "Coordinator", canAssignResources: true, canManageUsers: false }) });
   expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { roleId: 2, isSuperAdmin: false }, data: { isAdmin: true, adminRoleId: null } });
});
it("assigns employee roles across departments without moving employees' departments", async () => {
   vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 10, roleId: 4 }, { id: 11, roleId: 5 }] as never);
   await expect(assignStaffRoleAction(form({ roleId: "2", userIds: ["10", "11"] }))).rejects.toThrow("saved=1");
   expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: { in: [10, 11] } }, data: { roleId: 2, adminRoleId: null, isAdmin: true } });
});
it("rejects ineligible employees before changing assignments", async () => {
   vi.mocked(prisma.user.findMany).mockResolvedValue([]);
   await expect(assignStaffRoleAction(form({ roleId: "2", userIds: ["1"] }))).rejects.toThrow("Super Admin accounts");
   expect(prisma.user.updateMany).not.toHaveBeenCalled();
});
it.each(["", "2", "nonsense"])("blocks assigned-role deletion without a different replacement (%s)", async replacementRoleId => {
   vi.mocked(prisma.user.count).mockResolvedValue(1);
   await expect(deleteRoleAction(form({ roleId: "2", replacementRoleId }))).rejects.toThrow("different existing employee role");
   expect(prisma.role.delete).not.toHaveBeenCalled();
   expect(prisma.user.updateMany).not.toHaveBeenCalled();
});
it("reassigns every employee, including inactive staff, before deleting the role", async () => {
   vi.mocked(prisma.user.count).mockResolvedValueOnce(2).mockResolvedValueOnce(0);
   await expect(deleteRoleAction(form({ roleId: "2", replacementRoleId: "3" }))).rejects.toThrow("/admin/roles");
   expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { roleId: 2, isSuperAdmin: false }, data: { roleId: 3, adminRoleId: null, isAdmin: true } });
   expect(vi.mocked(prisma.user.updateMany).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(prisma.role.delete).mock.invocationCallOrder[0]);
   expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
});
it("preserves historical references and refuses deleting their role", async () => {
   vi.mocked(prisma.weeklyScore.count).mockResolvedValue(1);
   await expect(deleteRoleAction(form({ roleId: "2", replacementRoleId: "3" }))).rejects.toThrow("history");
   expect(prisma.user.updateMany).not.toHaveBeenCalled();
   expect(prisma.role.delete).not.toHaveBeenCalled();
});
it("prevents user-management-only staff from granting elevated roles", () => {
   expect(canAssignStaffRole({ role: { canManageUsers: true } }, { canManageUsers: true })).toBe(false);
   expect(canAssignStaffRole({ role: { canManageUsers: true } }, {})).toBe(true);
   expect(canAssignStaffRole({ role: { canManageStaffRoles: true } }, { canManageUsers: true })).toBe(true);
});
it("redirects legacy role forms instead of writing separate admin roles", async () => {
   await expect(createAdminRoleAction(form({ name: "Legacy" }))).rejects.toThrow("/admin/roles");
   expect(prisma.adminRole.create).not.toHaveBeenCalled();
});
it("checks permission before any role assignment", async () => {
   vi.mocked(requireCapability).mockRejectedValueOnce(new Error("Denied"));
   await expect(assignStaffRoleAction(form({ roleId: "2", userIds: ["10"] }))).rejects.toThrow("Denied");
   expect(prisma.$transaction).not.toHaveBeenCalled();
});
it.each([
   ["projects", true, false], ["all", true, true], ["self", false, false],
])("saves resource visibility %s as an exclusive permission scope", async (resourceVisibility, scoped, all) => {
   vi.mocked(prisma.role.create).mockResolvedValue({ id: 3 } as never);
   await expect(createRoleAction(form({ name: "Scoped role", permissionsIncluded: "on", resourceVisibility: String(resourceVisibility), canViewAllResources: "on" }))).rejects.toThrow("role=3");
   expect(prisma.role.create).toHaveBeenCalledWith({ data: expect.objectContaining({ canViewResources: scoped, canViewAllResources: all }) });
});
it.each([
   ["own", true, false], ["all", true, true], ["none", false, false],
])("saves department visibility %s independently of management permissions", async (departmentVisibility, scoped, all) => {
   vi.mocked(prisma.role.create).mockResolvedValue({ id: 3 } as never);
   await expect(createRoleAction(form({ name: "Scoped role", permissionsIncluded: "on", departmentVisibility: String(departmentVisibility) }))).rejects.toThrow("role=3");
   expect(prisma.role.create).toHaveBeenCalledWith({ data: expect.objectContaining({ canViewDepartments: scoped, canViewAllDepartments: all, canManageDepartments: false }) });
});
