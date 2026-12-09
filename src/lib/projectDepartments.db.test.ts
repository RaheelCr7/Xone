import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createProject, updateProject, getProjectById } from "@/lib/resource/resourceProjects";
import { getDepartmentDetail, getDepartmentsOverview } from "@/lib/departments";
import { changeDepartmentHead } from "@/lib/reporting/departmentHead";
let first: number, second: number;
beforeEach(async () => {
   await prisma.$transaction(async tx => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE='BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const table of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${table.TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
   first = (await prisma.department.create({ data: { name: "Project Delivery" } })).id;
   second = (await prisma.department.create({ data: { name: "Project Management" } })).id;
});
describe("project department setup", () => {
   it("links selected departments at creation, deduplicates them, and lists the project under each department", async () => {
      const project = await createProject({ projectCode: "A", name: "A", departmentIds: [first, second, first] });
      expect((await getProjectById(project.id))?.departments.map(row => row.departmentId).sort()).toEqual([first, second]);
      expect((await getDepartmentsOverview()).map(d => d.projects)).toEqual([1, 1]);
      expect(await prisma.auditLog.count({ where: { action: "PROJECT_DEPARTMENTS_UPDATED" } })).toBe(1);
   });
   it("includes projects through department resources and leaders without requiring a manual link, and deduplicates explicit links", async () => {
      const member = await prisma.user.create({ data: { username: "member", fullName: "Member", passwordHash: "x", departmentId: first } });
      const leader = await prisma.user.create({ data: { username: "head", fullName: "Head", passwordHash: "x", departmentId: second } });
      const project = await createProject({ projectCode: "A", name: "A", developmentManagerUserId: leader.id, projectManagerUserId: leader.id, departmentIds: [second] });
      await prisma.projectResourceAssignment.create({ data: { projectId: project.id, userId: member.id, allocationPercentage: 100, startDate: new Date(Date.now() - 86400000) } });
      const detail = await getDepartmentDetail(first);
      expect(detail?.projects).toBe(1);
      expect(detail?.projectList).toMatchObject([{ id: project.id, totalPeople: 2, departmentPeople: 1 }]);
      expect(detail?.members).toMatchObject([{ id: member.id, projects: [{ id: project.id, name: "A" }] }]);
      expect((await getDepartmentDetail(second))?.projects).toBe(1);
      expect((await getDepartmentsOverview()).map(d => d.projects)).toEqual([1, 1]);
   });
   it("includes upcoming work but excludes ended bookings and finished projects", async () => {
      const member = await prisma.user.create({ data: { username: "member", fullName: "Member", passwordHash: "x", departmentId: first } });
      for (const [code, status, startDate, plannedReleaseDate] of [
         ["UPCOMING", "ACTIVE", new Date(Date.now() + 86400000), null],
         ["ENDED", "ACTIVE", new Date(Date.now() - 86400000 * 10), new Date(Date.now() - 86400000)],
         ["DONE", "COMPLETED", new Date(Date.now() - 86400000), null],
      ] as const) {
         const project = await prisma.project.create({ data: { projectCode: code, name: code, status } });
         await prisma.projectResourceAssignment.create({ data: { projectId: project.id, userId: member.id, allocationPercentage: 100, startDate, plannedReleaseDate, status: code === "UPCOMING" ? "PLANNED" : "ACTIVE" } });
      }
      const detail = await getDepartmentDetail(first);
      expect(detail?.projectList.map(p => p.name)).toEqual(["UPCOMING"]);
      expect(detail).toMatchObject({ allocatedPeople: 0, freePeople: 1, members: [{ currentProjectCount: 0, projects: [{ name: "UPCOMING", current: false }] }] });
   });
   it("counts allocated, shared, and free department people using distinct current projects", async () => {
      const shared = await prisma.user.create({ data: { username: "shared", fullName: "Shared", passwordHash: "x", departmentId: first } });
      const free = await prisma.user.create({ data: { username: "free", fullName: "Free", passwordHash: "x", departmentId: first } });
      for (const code of ["A", "B"]) {
         const project = await prisma.project.create({ data: { projectCode: code, name: code } });
         await prisma.projectResourceAssignment.create({ data: { projectId: project.id, userId: shared.id, allocationPercentage: 100, startDate: new Date(Date.now() - 86400000) } });
      }
      const detail = await getDepartmentDetail(first);
      expect(detail).toMatchObject({ staff: 2, allocatedPeople: 1, freePeople: 1, allocatedPercent: 50 });
      expect(detail?.members.find(person => person.id === shared.id)).toMatchObject({ currentProjectCount: 2 });
      expect(detail?.members.find(person => person.id === free.id)).toMatchObject({ currentProjectCount: 0, projects: [] });
   });
   it("counts leadership bookings as allocated and does not mark future leaders allocated early", async () => {
      const leader = await prisma.user.create({ data: { username: "head", fullName: "Head", passwordHash: "x", departmentId: first } });
      const p = await createProject({ projectCode: "FUTURE", name: "Future", developmentManagerUserId: leader.id, startDate: new Date(Date.now() + 86400000 * 5) });
      expect(await getDepartmentDetail(first)).toMatchObject({ allocatedPeople: 0, freePeople: 1, members: [{ currentProjectCount: 0 }] });
      await prisma.project.update({ where: { id: p.id }, data: { startDate: new Date(Date.now() - 86400000) } });
      await prisma.projectResourceAssignment.updateMany({ where: { projectId: p.id }, data: { startDate: new Date(Date.now() - 86400000), status: "ACTIVE" } });
      expect(await getDepartmentDetail(first)).toMatchObject({ allocatedPeople: 1, freePeople: 0, members: [{ currentProjectCount: 1 }] });
   });
   it("changes only the head, allows candidates from any department, and records an audit", async () => {
      const head = await prisma.user.create({ data: { username: "head", fullName: "Head", passwordHash: "x", departmentId: second } });
      await prisma.department.update({ where: { id: first }, data: { kind: "DEVELOPMENT", active: false } });
      await changeDepartmentHead(first, head.id, head.id);
      expect(await prisma.department.findUniqueOrThrow({ where: { id: first } })).toMatchObject({ hodId: head.id, kind: "DEVELOPMENT", active: false });
      expect(await prisma.user.findUniqueOrThrow({ where: { id: head.id } })).toMatchObject({ departmentId: second, reportsToId: null });
      expect(await prisma.auditLog.count({ where: { action: "DEPARTMENT_HOD_ASSIGNED" } })).toBe(1);
      await changeDepartmentHead(first, head.id, head.id);
      expect(await prisma.auditLog.count({ where: { action: "DEPARTMENT_HOD_ASSIGNED" } })).toBe(1);
   });
   it("rejects invalid, inactive, and suspended heads without changing the department", async () => {
      const head = await prisma.user.create({ data: { username: "head", fullName: "Head", passwordHash: "x", isActive: false } });
      await expect(changeDepartmentHead(first, head.id, head.id)).rejects.toThrow("active, non-suspended");
      await prisma.user.update({ where: { id: head.id }, data: { isActive: true, isSuspended: true } });
      await expect(changeDepartmentHead(first, head.id, head.id)).rejects.toThrow("active, non-suspended");
      await expect(changeDepartmentHead(first, Number.NaN, head.id)).rejects.toThrow("valid head");
      expect(await prisma.department.findUniqueOrThrow({ where: { id: first } })).toMatchObject({ hodId: null });
   });
   it("rolls back project creation when departments are missing, invalid, or inactive", async () => {
      const inactive = await prisma.department.create({ data: { name: "Archived", active: false } });
      for (const ids of [[], [-1], [99999], [inactive.id]]) {
         await expect(createProject({ projectCode: "A", name: "A", departmentIds: ids })).rejects.toThrow(/department/i);
         expect(await prisma.project.count()).toBe(0);
      }
   });
   it("updates links with project details while retaining department and employee identities", async () => {
      const project = await createProject({ projectCode: "A", name: "A", departmentIds: [first] });
      await updateProject(project.id, { name: "Updated", departmentIds: [second] });
      expect((await getProjectById(project.id))?.departments.map(row => row.departmentId)).toEqual([second]);
      expect(await prisma.projectDepartment.findUnique({ where: { projectId_departmentId: { projectId: project.id, departmentId: first } } })).toMatchObject({ active: false });
      expect(await prisma.department.count()).toBe(2);
   });
   it("does not orphan an assigned person's departmental reporting when removing a link", async () => {
      const user = await prisma.user.create({ data: { username: "leader", fullName: "Leader", passwordHash: "x", departmentId: first } });
      const project = await createProject({ projectCode: "A", name: "A", departmentIds: [first, second], developmentManagerUserId: user.id });
      await expect(updateProject(project.id, { name: "Should roll back", departmentIds: [second] })).rejects.toThrow("still has people assigned");
      expect((await getProjectById(project.id))?.name).toBe("A");
      expect((await getProjectById(project.id))?.departments).toHaveLength(2);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).departmentId).toBe(first);
   });
});
