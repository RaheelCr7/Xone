import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getProjectDepartmentHeads } from "@/lib/reporting/projectDepartments";
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.project.findUnique).mockResolvedValue({ developmentManagerUserId: 172, projectManagerUserId: 155, hopUserId: null, developmentManager: { departmentId: 11 }, teams: [], assignments: [{ userId: 64 }] } as never);
  vi.mocked(prisma.user.findMany).mockResolvedValue([{ departmentId: 8 }, { departmentId: 11 }] as never);
  vi.mocked(prisma.projectDepartment.findMany).mockResolvedValue([]);
  vi.mocked(prisma.department.findMany).mockResolvedValue([{ id: 11, name: "Project Delivery", kind: "DEVELOPMENT", hodId: 159, hod: { fullName: "Current Head" } }] as never);
});
it("uses the development manager's department for legacy projects and ignores assignees' other departments", async () => {
  const result = await getProjectDepartmentHeads(25);
  expect(prisma.department.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [11] }, active: true } }));
  expect(result[0]).toMatchObject({ departmentId: 11, hodId: 159, hodName: "Current Head" });
});
it("prefers explicit project departments over employee department inference", async () => {
  vi.mocked(prisma.projectDepartment.findMany).mockResolvedValue([{ departmentId: 12, department: { id: 12, name: "Department", kind: null, hodId: null, hod: null } }] as never);
  await getProjectDepartmentHeads(25);
  expect(prisma.department.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [12] }, active: true } }));
});
it("does not invent a project department from unrelated employees when ownership is unset", async () => {
  vi.mocked(prisma.project.findUnique).mockResolvedValue({ developmentManagerUserId: null, developmentManager: null, projectManagerUserId: null, hopUserId: null, teams: [], assignments: [{ userId: 64 }] } as never);
  expect(await getProjectDepartmentHeads(25)).toEqual([]);
  expect(prisma.department.findMany).not.toHaveBeenCalled();
});
