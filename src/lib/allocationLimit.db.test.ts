import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAssignment, createAssignmentWithConfirmation, updateAssignmentWithConfirmation } from "@/lib/resource/resourceAssignments";
import { removeProjectMember } from "@/lib/resource/resourceReleases";
import { getResourceContext } from "@/lib/resource/public";
import { getAllocationSummary } from "@/lib/resource/resourceAllocationMath";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
const date = (day: string) => new Date(`${day}T00:00:00Z`);
let userId: number, projectId: number;
beforeEach(async () => {
   // dbTestSetup only permits a named disposable database; never use the application database.
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   }, { timeout: 60_000 });
   userId = (await prisma.user.create({ data: { username: "resource", fullName: "Resource", passwordHash: "x" } })).id;
   projectId = (await prisma.project.create({ data: { name: "Project", projectCode: "P1", status: "ACTIVE" } })).id;
});
const input = (percent: number, start = "2026-12-07", end: string | null = null) => ({ userId, projectId, allocationPercentage: percent, startDate: date(start), plannedReleaseDate: end ? date(end) : null });

describe("automatic sharing and removal in MySQL", () => {
   it("removes an assignment started today, preserves history, and frees capacity immediately", async () => {
      const start = new Date();
      start.setUTCHours(0, 0, 0, 0);
      const first = await createAssignment({ ...input(100), startDate: start });
      const removed = await removeProjectMember(first.assignment!.id, userId);
      expect(removed.status).toBe("RELEASED");
      expect(removed.actualReleaseDate!.getTime()).toBeGreaterThanOrEqual(start.getTime());
      const remaining = await prisma.projectResourceAssignment.findMany({ where: { userId } });
      expect(getAllocationSummary(remaining)).toMatchObject({ totalAllocation: 0, availableCapacity: 100, utilizationStatus: "BENCH" });
      await expect(createAssignment({ ...input(100), startDate: new Date() })).resolves.toMatchObject({ requiresConfirmation: false });
      expect(await prisma.projectResourceAssignment.count()).toBe(2);
      expect(await prisma.user.count({ where: { id: userId, isActive: true } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: "RESOURCE_REMOVED_FROM_PROJECT" } })).toBe(1);
   });
   it("cancels a future booking without deleting it", async () => {
      const future = new Date(Date.now() + 10 * 86_400_000);
      const first = await createAssignment({ ...input(100), startDate: future });
      const cancelled = await removeProjectMember(first.assignment!.id, userId);
      expect(cancelled.status).toBe("CANCELLED");
      expect(cancelled.actualReleaseDate).toBeNull();
      expect(await prisma.projectResourceAssignment.count()).toBe(1);
   });
   it("does not remove an outgoing assignment while a transfer is pending", async () => {
      const first = await createAssignment(input(100));
      const boundary = new Date(Date.now() + 10 * 86_400_000);
      await prisma.projectResourceAssignment.update({ where: { id: first.assignment!.id }, data: { plannedReleaseDate: boundary, status: "RELEASE_SCHEDULED" } });
      await prisma.projectResourceAssignment.create({ data: { projectId, userId, allocationPercentage: 100, startDate: boundary, status: "PLANNED", predecessorAssignmentId: first.assignment!.id } });
      await expect(removeProjectMember(first.assignment!.id, userId)).rejects.toThrow("Cancel move first");
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: first.assignment!.id } })).status).toBe("RELEASE_SCHEDULED");
   });

   it("uses equal shares across distinct projects and ignores manual percentages", async () => {
      const second = await prisma.project.create({ data: { name: "Second", projectCode: "P2", status: "ACTIVE" } });
      const first = await createAssignment(input(60));
      await createAssignmentWithConfirmation({ ...input(1), projectId: second.id, confirmed: true });
      await updateAssignmentWithConfirmation(first.assignment!.id, { allocationPercentage: 99 }, true);
      const context = await getResourceContext(userId, date("2026-12-08"));
      expect(context).toMatchObject({ totalAllocation: 100, isShared: true });
      expect(context?.currentAssignments.map(a => a.allocationPercentage)).toEqual([50, 50]);
   });
   it("recalculates after an immediate removal", async () => {
      const second = await prisma.project.create({ data: { name: "Second", projectCode: "P2", status: "ACTIVE" } });
      await createAssignment(input(100));
      const added = await createAssignment({ ...input(100), projectId: second.id });
      expect((await getResourceContext(userId))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([50, 50]);
      await removeProjectMember(added.assignment!.id, userId);
      expect((await getResourceContext(userId))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([100]);
   });
   it("automatically shares future overlaps and returns to 100% at the release boundary", async () => {
      const second = await prisma.project.create({ data: { name: "Second", projectCode: "P2", status: "ACTIVE" } });
      await createAssignment(input(100, "2026-12-07", "2027-01-01"));
      await createAssignment({ ...input(100, "2026-12-21", "2027-02-01"), projectId: second.id });
      expect((await getResourceContext(userId, date("2026-12-08")))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([100]);
      expect((await getResourceContext(userId, date("2026-12-22")))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([50, 50]);
      expect((await getResourceContext(userId, date("2027-01-01")))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([100]);
   });
});
