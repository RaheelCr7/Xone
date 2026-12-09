import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { getOrganisationHierarchy, saveOrganisationReporting } from "@/lib/organisationHierarchy";

const root = { id: 9, isSuperAdmin: true } as UserWithRole;
const manager = { id: 8, isSuperAdmin: false, adminRole: { canManageUsers: true } } as UserWithRole;
const employee = { id: 1, isActive: true, isSuspended: false, isSuperAdmin: false, reportsToId: 2, roleId: 1, departmentId: 1, jobTitle: "Developer" };
const input = { employeeId: 1, roleId: 1, departmentId: 1, reportsToId: 2, jobTitle: "Engineer" };
beforeEach(() => {
   vi.clearAllMocks();
   vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)) as never);
   vi.mocked(prisma.user.findUnique).mockImplementation((async ({ where }: { where: { id: number } }) => ({ ...employee, id: where.id })) as never);
   vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 1, reportsToId: 2 }, { id: 2, reportsToId: null }] as never);
   vi.mocked(prisma.role.findUnique).mockResolvedValue({ id: 1, departmentId: 1, isTopOfHierarchy: false } as never);
   vi.mocked(prisma.department.findUnique).mockResolvedValue({ id: 1, active: true } as never);
   vi.mocked(prisma.user.update).mockResolvedValue(employee as never);
   vi.mocked(prisma.auditLog.create).mockResolvedValue({ id: 1 } as never);
});
describe("organisation hierarchy access and mutations", () => {
   it("refuses non-Super Admin writes before touching the database", async () => {
      await expect(saveOrganisationReporting(manager, input)).rejects.toThrow("Only Super Admin");
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });
   it("refuses organisation reads without an administrative viewing capability", async () => {
      await expect(getOrganisationHierarchy({ id: 4, isSuperAdmin: false, adminRole: null } as UserWithRole)).rejects.toThrow("permission");
      expect(prisma.user.findMany).not.toHaveBeenCalled();
   });
   it("writes only reporting fields and an audit event in one serializable transaction", async () => {
      await saveOrganisationReporting(root, input);
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { roleId: 1, departmentId: 1, reportsToId: 2, jobTitle: "Engineer" } });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "ORGANISATION_REPORTING_UPDATED", actorId: 9, targetUserId: 1 }) }));
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
   });
   it("rejects circular reporting, including stale or forged manager choices", async () => {
      await expect(saveOrganisationReporting(root, { ...input, reportsToId: 1 })).rejects.toThrow("circular");
      expect(prisma.user.update).not.toHaveBeenCalled();
   });
   it("rejects a role's mismatched department", async () => {
      vi.mocked(prisma.department.findUnique).mockResolvedValue({ id: 2, active: true } as never);
      await expect(saveOrganisationReporting(root, { ...input, departmentId: 2 })).rejects.toThrow("another department");
      expect(prisma.user.update).not.toHaveBeenCalled();
   });
   it("protects system administrators from business reporting changes", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ ...employee, isSuperAdmin: true } as never);
      await expect(saveOrganisationReporting(root, input)).rejects.toThrow("outside the business hierarchy");
      expect(prisma.user.update).not.toHaveBeenCalled();
   });
   it("does not allow a top-level role to have a manager", async () => {
      vi.mocked(prisma.role.findUnique).mockResolvedValue({ id: 1, departmentId: 1, isTopOfHierarchy: true } as never);
      await expect(saveOrganisationReporting(root, input)).rejects.toThrow("cannot report");
      await saveOrganisationReporting(root, { ...input, reportsToId: null });
      expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ reportsToId: null }) }));
   });
});
