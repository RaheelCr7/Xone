import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createProject, updateProject, getProjectById } from "@/lib/resourceProjects";
import { createTeam, updateTeam } from "@/lib/resourceTeams";
import { setLeadershipAllocation } from "@/lib/project/leadershipAllocations";
import { createAssignment } from "@/lib/resource/resourceAssignments";
import { cancelScheduledRelease, changeReleaseDate, processDueReleases, scheduleRelease, removeProjectMember } from "@/lib/resource/resourceReleases";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { getResourceContext } from "@/lib/resource/public";

import { moveResource, cancelScheduledTransfer } from "@/lib/resource/resourceTransfers";
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
afterEach(() => vi.useRealTimers());
let leader: number, other: number;
beforeEach(async () => {
   await prisma.$transaction(async tx => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE='BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const table of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${table.TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
   const department = await prisma.department.create({ data: { name: "Project Management" } });
   leader = (await prisma.user.create({ data: { username: "leader", fullName: "Leader", passwordHash: "x", departmentId: department.id } })).id;
   other = (await prisma.user.create({ data: { username: "other", fullName: "Other", passwordHash: "x", departmentId: department.id } })).id;
});
const project = (code: string, percentages?: Record<string, number>) => createProject({ projectCode: code, name: code, developmentManagerUserId: leader, leadershipAllocationPercentages: percentages });
describe("leadership capacity bookings", () => {
   it("defaults to one real 100% booking, visible in the resource context", async () => {
      const p = await project("ONE");
      expect(await prisma.projectResourceAssignment.findMany({ where: { projectId: p.id } })).toMatchObject([{ userId: leader, allocationPercentage: 100, isLeadershipBooking: true }]);
      expect(await getResourceContext(leader)).toMatchObject({ totalAllocation: 100, allocationStatus: "FULLY_ALLOCATED" });
   });
   it("counts multiple leadership roles for one person only once", async () => {
      const p = await createProject({ projectCode: "ONE", name: "ONE", developmentManagerUserId: leader, projectManagerUserId: leader, deliveryManagerUserId: leader, initialTeamLeadUserIds: [leader] });
      expect(await prisma.projectResourceAssignment.count({ where: { projectId: p.id, userId: leader } })).toBe(1);
   });
   it("automatically splits shared leaders equally and ignores old percentage edits", async () => {
      const a = await project("A", { [leader]: 60 });
      const b = await project("B", { [leader]: 40 });
      await expect(setLeadershipAllocation(b.id, leader, 41, leader)).resolves.toBeUndefined();
      await expect(setLeadershipAllocation(a.id, leader, 50, leader)).resolves.toBeUndefined();
      expect((await getResourceContext(leader))?.totalAllocation).toBe(100);
   });
   it("allows a leader to join another project and shares capacity equally", async () => {
      await project("A");
      await expect(project("B")).resolves.toMatchObject({ name: "B" });
      expect(await prisma.project.count()).toBe(2);
      expect((await getResourceContext(leader))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([50, 50]);
   });
   it("shares leadership and normal resource memberships equally", async () => {
      await project("A");
      const b = await prisma.project.create({ data: { projectCode: "B", name: "B" } });
      await createAssignment({ projectId: b.id, userId: leader, allocationPercentage: 1 });
      expect((await getResourceContext(leader))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([50, 50]);
   });
   it("does not add another 100% to a leader's existing resource booking", async () => {
      const p = await createProject({ projectCode: "A", name: "A" });
      await prisma.projectResourceAssignment.create({ data: { projectId: p.id, userId: leader, allocationPercentage: 60, startDate: new Date(Date.now() - 1000) } });
      await updateProject(p.id, { developmentManagerUserId: leader }, leader);
      expect(await prisma.projectResourceAssignment.count()).toBe(1);
      expect((await getResourceContext(leader))?.totalAllocation).toBe(100);
   });
   it("releases a replaced leader's managed booking and books the replacement", async () => {
      const p = await project("A");
      await updateProject(p.id, { developmentManagerUserId: other }, leader);
      expect((await getResourceContext(leader))?.totalAllocation).toBe(0);
      expect((await getResourceContext(other))?.totalAllocation).toBe(100);
   });
   it("adds and removes a Team Lead booking while keeping other leaders' bookings", async () => {
      const p = await project("A");
      const team = await createTeam({ projectId: p.id, name: "Team", teamLeadUserId: other });
      expect((await getResourceContext(other))?.totalAllocation).toBe(100);
      await updateTeam(team.id, { active: false });
      expect((await getResourceContext(other))?.totalAllocation).toBe(0);
      expect((await getResourceContext(leader))?.totalAllocation).toBe(100);
   });
   it("rejects non-leaders and ignores legacy percentage values", async () => {
      const p = await project("A");
      await expect(setLeadershipAllocation(p.id, other, 50, leader)).rejects.toThrow("current project leader");
      for (const value of [0, 101, 50.5, "invalid"]) await expect(setLeadershipAllocation(p.id, leader, value, leader)).resolves.toBeUndefined();
   });
   it("removes leadership membership and capacity together while retaining history", async () => {
      const p = await createProject({ projectCode: "A", name: "A", developmentManagerUserId: leader, projectManagerUserId: leader, deliveryManagerUserId: leader, initialTeamLeadUserIds: [leader] });
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: p.id } });
      await removeProjectMember(booking.id, other);
      expect(await prisma.project.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ developmentManagerUserId: null, projectManagerUserId: null, deliveryManagerUserId: null });
      expect(await prisma.projectTeam.findFirstOrThrow({ where: { projectId: p.id } })).toMatchObject({ teamLeadUserId: null });
      expect(await prisma.projectDevelopmentManagerPeriod.count({ where: { projectId: p.id, effectiveTo: null } })).toBe(0);
      expect((await getResourceContext(leader))?.totalAllocation).toBe(0);
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: "RELEASED", isLeadershipBooking: true });
      await updateProject(p.id, { name: "Updated" }, other);
      expect(await prisma.projectResourceAssignment.count({ where: { projectId: p.id, status: "ACTIVE" } })).toBe(0);
   });
   it("preserves a leadership release date through project edits, then clears the role when due", async () => {
      const p = await createProject({ projectCode: "A", name: "A", developmentManagerUserId: leader, expectedEndDate: new Date(Date.now() + 40 * 86400000) });
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: p.id } });
      const end = new Date(Date.now() + 10 * 86400000);
      await scheduleRelease(booking.id, { plannedReleaseDate: end, scheduledByUserId: other });
      const later = new Date(end.getTime() + 86400000);
      await changeReleaseDate(booking.id, { plannedReleaseDate: later, changedByUserId: other });
      await updateProject(p.id, { name: "Updated" }, other);
      await expect(updateProject(p.id, { expectedEndDate: new Date(end.getTime() - 86400000) }, other)).rejects.toThrow("Update its dates");
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: "RELEASE_SCHEDULED", plannedReleaseDate: later });
      expect((await getResourceContext(leader))?.totalAllocation).toBe(100);
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(later.getTime() + 86400000));
      expect(await processDueReleases([booking.id])).toBe(1);
      expect(await prisma.project.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ developmentManagerUserId: null });
      expect((await getResourceContext(leader))?.totalAllocation).toBe(0);
   });
   it("can cancel a leadership release and restore the project end fallback", async () => {
      const p = await project("A");
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: p.id } });
      await scheduleRelease(booking.id, { plannedReleaseDate: new Date(Date.now() + 10 * 86400000), scheduledByUserId: other });
      await cancelScheduledRelease(booking.id, other);
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: "ACTIVE", plannedReleaseDate: null });
      expect((await getResourceContext(leader))?.totalAllocation).toBe(100);
   });
   it("moves a leader to a destination team without overwriting its leadership, and supports cancelling the move", async () => {
      const source = await project("A");
      const target = await createProject({ projectCode: "B", name: "B", developmentManagerUserId: other, initialTeamLeadUserIds: [other] });
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: source.id } });
      const effective = new Date(Date.now() + 10 * 86400000);
      const moved = await moveResource({ assignmentId: booking.id, targetProjectId: target.id, targetTeamLeadUserId: other, effectiveDate: effective, actorId: other });
      expect(moved.assignment).toMatchObject({ projectId: target.id, userId: leader, isLeadershipBooking: false, projectRole: null });
      await updateProject(source.id, { name: "Updated" }, other);
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ status: "RELEASE_SCHEDULED", plannedReleaseDate: effective });
      await cancelScheduledTransfer(booking.id, other);
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: moved.assignment!.id } })).toMatchObject({ status: "CANCELLED" });
      expect(await prisma.project.findUniqueOrThrow({ where: { id: source.id } })).toMatchObject({ developmentManagerUserId: leader });
   });
   it.each([false, true])("clears source leadership when a move takes effect (future=%s)", async (future) => {
      const source = await project("A");
      const target = await createProject({ projectCode: "B", name: "B", developmentManagerUserId: other, initialTeamLeadUserIds: [other] });
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: source.id } });
      await prisma.projectResourceAssignment.update({ where: { id: booking.id }, data: { startDate: new Date(Date.now() - 2 * 86400000) } });
      const effective = new Date(Date.now() + (future ? 10 * 86400000 : 0));
      const moved = await moveResource({ assignmentId: booking.id, targetProjectId: target.id, targetTeamLeadUserId: other, effectiveDate: effective, actorId: other });
      if (future) {
         vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(effective.getTime() + 86400000));
         await processDueReleases([booking.id]);
      }
      expect(await prisma.project.findUniqueOrThrow({ where: { id: source.id } })).toMatchObject({ developmentManagerUserId: null });
      expect(await prisma.project.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ developmentManagerUserId: other });
      expect((await getResourceContext(leader))?.currentAssignments).toMatchObject([{ assignmentId: moved.assignment!.id, projectId: target.id, allocationPercentage: 100 }]);
   });
   it("edits an upcoming leadership booking without creating a second booking during synchronization", async () => {
      const startDate = new Date(Date.now() + 5 * 86400000);
      const p = await createProject({ projectCode: "A", name: "A", developmentManagerUserId: leader, startDate });
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: p.id } });
      const end = new Date(startDate.getTime() + 10 * 86400000);
      await scheduleRelease(booking.id, { plannedReleaseDate: end, scheduledByUserId: other });
      await updateProject(p.id, { name: "Updated" }, other);
      expect(await prisma.projectResourceAssignment.findMany({ where: { projectId: p.id } })).toMatchObject([{ id: booking.id, plannedReleaseDate: end }]);
   });
   it("recalculates shares when project dates extend a leadership booking", async () => {
      const start = new Date(Date.now() + 86400000 * 10);
      const a = await createProject({ projectCode: "A", name: "A", developmentManagerUserId: leader, expectedEndDate: new Date(Date.now() + 86400000) });
      await createProject({ projectCode: "B", name: "B", developmentManagerUserId: leader, startDate: start });
      await updateProject(a.id, { expectedEndDate: new Date(start.getTime() + 86400000) }, leader);
      expect((await getResourceContext(leader, start))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([50, 50]);
   });

   it("returns calculated shares in nested lists without changing stored history", async () => {
      const first = await project("A"); await project("B"); await project("C");
      expect((await getProjectById(first.id))?.assignments[0].allocationPercentage).toBe(33.34);
      const users = await withAutomaticRelations(prisma.user.findUniqueOrThrow({ where: { id: leader }, select: { id: true, projectAssignments: { select: { id: true, allocationPercentage: true } } } }));
      expect(users.projectAssignments.map(a => a.allocationPercentage).sort()).toEqual([33.33, 33.33, 33.34]);
      expect((await prisma.projectResourceAssignment.findMany({ where: { userId: leader } })).every(a => a.allocationPercentage === 100)).toBe(true);
   });

});
