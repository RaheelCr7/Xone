import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createUserAction, updateUserFieldAction } from "@/app/admin/users/actions";
import { createDepartmentAction } from "@/app/admin/departments/actions";
import { importPeople } from "@/lib/user/importPeople";

vi.mock("@/lib/auth", () => ({ requireCapability: vi.fn(async () => ({ id: 1, isSuperAdmin: true })), hashPassword: vi.fn(async () => "hash"), isSuperAdmin: vi.fn(() => true) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(decodeURIComponent(url)); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email", () => ({ notify: vi.fn() }));
const form = (fields: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(fields)) data.set(key, value); return data; };
const create = { fullName: "Resource", username: "resource", password: "long-password", roleId: "1", email: "", departmentId: "", reportsToId: "", jobTitle: "", discipline: "" };
beforeEach(() => {
   vi.clearAllMocks();
   vi.mocked(prisma.role.findUnique).mockResolvedValue({ id: 1, departmentId: null, isTopOfHierarchy: true } as never);
   vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)) as never);
});
describe("department membership", () => {
   it("rejects creating an employee without a department before hashing or writing", async () => {
      await expect(createUserAction(form(create))).rejects.toThrow("Every resource must belong");
      expect(prisma.user.create).not.toHaveBeenCalled();
   });
   it("rejects inactive departments on employee creation", async () => {
      vi.mocked(prisma.department.findUnique).mockResolvedValue({ id: 2, active: false } as never);
      await expect(createUserAction(form({ ...create, departmentId: "2" }))).rejects.toThrow("active department");
      expect(prisma.user.create).not.toHaveBeenCalled();
   });
   it("rejects removing an employee's department from profile editing", async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, role: { departmentId: null }, isSuperAdmin: false } as never);
      await expect(updateUserFieldAction(form({ userId: "2", field: "departmentId", value: "" }))).rejects.toThrow("Every resource must belong");
      expect(prisma.user.update).not.toHaveBeenCalled();
   });
   it("creates a department without looking up or requiring a unit", async () => {
      vi.mocked(prisma.department.create).mockResolvedValue({ id: 8 } as never);
      await expect(createDepartmentAction(form({ name: "Engineering", kind: "DEVELOPMENT" }))).rejects.toThrow('Created "Engineering".');
      expect(prisma.unit.findUnique).not.toHaveBeenCalled();
      expect(prisma.department.create).toHaveBeenCalledWith({ data: { name: "Engineering", kind: "DEVELOPMENT", hodId: null } });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "DEPARTMENT_CREATED" }) }));
   });
   it.each([null, 2])("rejects imports with missing or inactive department defaults (%s)", async (departmentId) => {
      vi.mocked(prisma.role.findMany).mockResolvedValue([{ id: 1, name: "Engineer", departmentId: null, isTopOfHierarchy: true }] as never);
      vi.mocked(prisma.department.findMany).mockResolvedValue([{ id: 2, name: "Engineering", active: false }] as never);
      vi.mocked(prisma.user.findMany).mockResolvedValue([]);
      const result = await importPeople(1, [{ fullName: "Resource", email: "", username: "resource", level: "Engineer", department: "", reportsTo: "", jobTitle: "" }], { roleId: 1, departmentId, reportsToId: null });
      expect(result.errors[0].message).toContain("active department is required");
      expect(result.created).toHaveLength(0);
      expect(prisma.user.create).not.toHaveBeenCalled();
   });
});
