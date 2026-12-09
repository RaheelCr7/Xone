import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { changeDepartmentHeadAction, updateDepartmentAction } from "@/app/admin/departments/actions";
import { setDepartmentHeadAction } from "@/app/admin/projects/actions";
import { changeDepartmentHead } from "@/lib/reporting/departmentHead";
const actor = vi.hoisted(() => ({ id: 1, isSuperAdmin: false }));
vi.mock("@/lib/auth", () => ({ requireCapability: vi.fn(async () => actor), isSuperAdmin: (user: typeof actor) => user.isSuperAdmin }));
vi.mock("@/lib/reporting/departmentHead", () => ({ changeDepartmentHead: vi.fn(async () => ({})) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));
const form = () => { const data = new FormData(); data.set("departmentId", "11"); data.set("hodId", "159"); data.set("projectId", "25"); data.set("returnTo", "/admin/departments/11"); return data; };
beforeEach(() => { actor.isSuperAdmin = false; vi.mocked(changeDepartmentHead).mockClear(); });
describe("department head editing", () => {
   it("blocks a department administrator who is not Super Admin", async () => {
      await expect(changeDepartmentHeadAction(form())).rejects.toThrow(/Only%20a%20Super%20Admin/);
      expect(changeDepartmentHead).not.toHaveBeenCalled();
   });
   it("allows Super Admin", async () => {
      actor.isSuperAdmin = true;
      await expect(changeDepartmentHeadAction(form())).rejects.toThrow("REDIRECT:/admin/departments/11?headSaved=1");
      expect(changeDepartmentHead).toHaveBeenCalledWith(11, 159, 1);
   });
   it("blocks the project-page head editor for non-super admins", async () => {
      await expect(setDepartmentHeadAction(form())).rejects.toThrow(/Only%20a%20Super%20Admin/);
      expect(prisma.department.update).not.toHaveBeenCalled();
   });
   it("blocks changing the head through the older settings action", async () => {
      vi.mocked(prisma.$transaction).mockImplementationOnce((async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)) as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 159, isActive: true, isSuspended: false } as never);
      vi.mocked(prisma.department.findUnique).mockResolvedValue({ id: 11, hodId: 9 } as never);
      await expect(updateDepartmentAction(form())).rejects.toThrow(/Only%20a%20Super%20Admin/);
      expect(prisma.department.update).not.toHaveBeenCalled();
   });
});
