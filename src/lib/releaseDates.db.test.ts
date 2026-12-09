import { scheduleRelease, changeReleaseDate, bulkScheduleRelease } from "@/lib/resource/resourceReleases";
import { updateProject } from "@/lib/resource/resourceProjects";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAssignment, updateAssignmentWithConfirmation } from "@/lib/resource/resourceAssignments";
import { getResourceContext } from "@/lib/resource/public";
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
const day = (date: string) => new Date(`${date}T00:00:00Z`);
let userId: number, projectId: number;
beforeEach(async () => {
   await prisma.$transaction(async tx => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE='BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const table of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${table.TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
   userId = (await prisma.user.create({ data: { username: "resource", fullName: "Resource", passwordHash: "x" } })).id;
   projectId = (await prisma.project.create({ data: { projectCode: "A", name: "A", status: "ACTIVE", expectedEndDate: day("2026-12-31") } })).id;
});
const assign = (extra = {}) => createAssignment({ projectId, userId, allocationPercentage: 100, startDate: day("2026-12-01"), ...extra });
describe("inherited release dates in MySQL", () => {
   it("keeps a blank release following project end, including the final day", async () => {
      const result = await assign();
      expect((await getResourceContext(userId, day("2026-12-31")))?.currentAssignments[0].plannedReleaseDate).toEqual(day("2027-01-01"));
      expect((await getResourceContext(userId, day("2027-01-01")))?.allocationStatus).toBe("BENCH");
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: result.assignment!.id } })).plannedReleaseDate).toBeNull();
   });
   it("follows a changed project end without overwriting the blank release", async () => {
      await assign();
      await prisma.project.update({ where: { id: projectId }, data: { expectedEndDate: day("2027-01-31") } });
      expect((await getResourceContext(userId, day("2027-01-15")))?.availableFrom).toEqual(day("2027-02-01"));
   });
   it("uses the latest ending project for overall availability and rebalances shares after the earlier one ends", async () => {
      await assign();
      const second = await prisma.project.create({ data: { projectCode: "B", name: "B", status: "ACTIVE", expectedEndDate: day("2027-02-28") } });
      await assign({ projectId: second.id });
      expect((await getResourceContext(userId, day("2026-12-08")))?.availableFrom).toEqual(day("2027-03-01"));
      expect((await getResourceContext(userId, day("2027-01-01")))?.currentAssignments.map(a => a.allocationPercentage)).toEqual([100]);
   });
   it("preserves an explicit release even after project dates change", async () => {
      await assign({ plannedReleaseDate: day("2026-12-20") });
      await prisma.project.update({ where: { id: projectId }, data: { expectedEndDate: day("2027-01-31") } });
      expect((await getResourceContext(userId, day("2026-12-08")))?.availableFrom).toEqual(day("2026-12-20"));
   });
   it("leaves availability unknown if a project itself has no end date", async () => {
      await prisma.project.update({ where: { id: projectId }, data: { expectedEndDate: null } });
      await assign();
      expect((await getResourceContext(userId))?.availableFrom).toBeNull();
   });
   it("rejects an inherited assignment that starts after its project ends", async () => {
      await expect(assign({ startDate: day("2027-01-01") })).rejects.toThrow("after the project ends");
      expect(await prisma.projectResourceAssignment.count()).toBe(0);
   });
   it("rejects create and edit release dates after the project end, including for a shared person", async () => {
      const second = await prisma.project.create({ data: { projectCode: "B", name: "B", status: "ACTIVE", expectedEndDate: day("2027-03-31") } });
      await assign({ projectId: second.id });
      await expect(assign({ plannedReleaseDate: day("2027-01-01") })).rejects.toThrow("Release date cannot be later");
      const result = await assign({ plannedReleaseDate: day("2026-12-31") });
      await expect(updateAssignmentWithConfirmation(result.assignment!.id, { plannedReleaseDate: day("2027-01-02") }, false)).rejects.toThrow("Release date cannot be later");
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: result.assignment!.id } })).plannedReleaseDate).toEqual(day("2026-12-31"));
   });
   it("rejects individual and bulk release extensions beyond the project end", async () => {
      const team = await prisma.projectTeam.create({ data: { projectId, name: "Team" } });
      const result = await assign({ projectTeamId: team.id });
      const id = result.assignment!.id;
      await expect(scheduleRelease(id, { plannedReleaseDate: day("2027-01-01"), scheduledByUserId: userId })).rejects.toThrow("Release date cannot be later");
      await expect(bulkScheduleRelease(team.id, { plannedReleaseDate: day("2027-01-01"), scheduledByUserId: userId })).rejects.toThrow("Release date cannot be later");
      await scheduleRelease(id, { plannedReleaseDate: day("2026-12-20"), scheduledByUserId: userId });
      await expect(changeReleaseDate(id, { plannedReleaseDate: day("2027-01-01"), changedByUserId: userId })).rejects.toThrow("Release date cannot be later");
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id } })).plannedReleaseDate).toEqual(day("2026-12-20"));
   });
   it("prevents shortening a project past an explicit assignment release", async () => {
      await assign({ plannedReleaseDate: day("2026-12-20") });
      await expect(updateProject(projectId, { expectedEndDate: day("2026-12-19") })).rejects.toThrow("Update its dates");
      expect((await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).expectedEndDate).toEqual(day("2026-12-31"));
   });
   it("bounds legacy dates and separates release display from first availability", async () => {
      await prisma.projectResourceAssignment.create({ data: { projectId, userId, allocationPercentage: 100, startDate: day("2026-12-01"), plannedReleaseDate: day("2027-02-01"), status: "ACTIVE" } });
      const context = await getResourceContext(userId, day("2026-12-08"));
      expect(context?.currentAssignments[0].releaseDate).toEqual(day("2026-12-31"));
      expect(context?.availableFrom).toEqual(day("2027-01-01"));
      expect((await getResourceContext(userId, day("2027-01-01")))?.allocationStatus).toBe("BENCH");
   });

});

import { afterEach } from "vitest";
import { changeFutureAssignmentStart } from "@/lib/resource/resourceStartDates";
import { createProject } from "@/lib/resource/resourceProjects";

describe("changing future assignment start dates", () => {
   beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(day("2026-12-08"));
   });
   afterEach(() => vi.useRealTimers());
   it("reschedules a future booking and recalculates its visibility", async () => {
      const booking = await assign({ startDate: day("2026-12-15") });
      await changeFutureAssignmentStart(booking.assignment!.id, day("2026-12-20"), userId);
      expect((await getResourceContext(userId, day("2026-12-16")))?.currentAssignments).toEqual([]);
      expect((await getResourceContext(userId, day("2026-12-20")))?.currentAssignments).toMatchObject([{ startDate: day("2026-12-20"), allocationPercentage: 100 }]);
   });
   it("can bring a future booking forward to today", async () => {
      const booking = await assign({ startDate: day("2026-12-15") });
      expect(await changeFutureAssignmentStart(booking.assignment!.id, day("2026-12-08"), userId)).toMatchObject({ status: "ACTIVE" });
      expect((await getResourceContext(userId))?.totalAllocation).toBe(100);
   });
   it("rejects started bookings, invalid dates, past dates, and dates after project end", async () => {
      const started = await assign();
      await expect(changeFutureAssignmentStart(started.assignment!.id, day("2026-12-15"), userId)).rejects.toThrow("future start date");
      const upcoming = await assign({ startDate: day("2026-12-15") });
      await expect(changeFutureAssignmentStart(upcoming.assignment!.id, new Date("invalid"), userId)).rejects.toThrow("valid start date");
      await expect(changeFutureAssignmentStart(upcoming.assignment!.id, day("2026-12-07"), userId)).rejects.toThrow("past");
      await expect(changeFutureAssignmentStart(upcoming.assignment!.id, day("2027-01-01"), userId)).rejects.toThrow("project end date");
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: upcoming.assignment!.id } })).toMatchObject({ startDate: day("2026-12-15") });
   });
   it("respects both the project start and the existing release date", async () => {
      await prisma.project.update({ where: { id: projectId }, data: { startDate: day("2026-12-10") } });
      const booking = await assign({ startDate: day("2026-12-15"), plannedReleaseDate: day("2026-12-25") });
      await expect(changeFutureAssignmentStart(booking.assignment!.id, day("2026-12-09"), userId)).rejects.toThrow("project start date");
      await expect(changeFutureAssignmentStart(booking.assignment!.id, day("2026-12-25"), userId)).rejects.toThrow("before the release date");
   });
   it("keeps a leadership start change after unrelated project edits", async () => {
      const p = await createProject({ projectCode: "LEAD", name: "Leadership", developmentManagerUserId: userId, startDate: day("2026-12-15"), expectedEndDate: day("2026-12-31") });
      const booking = await prisma.projectResourceAssignment.findFirstOrThrow({ where: { projectId: p.id, userId } });
      await changeFutureAssignmentStart(booking.id, day("2026-12-20"), userId);
      await updateProject(p.id, { name: "Renamed" }, userId);
      expect(await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({ startDate: day("2026-12-20"), isLeadershipBooking: true, status: "PLANNED" });
   });
   it("protects linked transfers and cancelled bookings", async () => {
      const source = await assign();
      const booking = await assign({ startDate: day("2026-12-15") });
      await prisma.projectResourceAssignment.update({ where: { id: booking.assignment!.id }, data: { predecessorAssignmentId: source.assignment!.id } });
      await expect(changeFutureAssignmentStart(booking.assignment!.id, day("2026-12-20"), userId)).rejects.toThrow("linked to a move");
      await prisma.projectResourceAssignment.update({ where: { id: booking.assignment!.id }, data: { status: "CANCELLED" } });
      await expect(changeFutureAssignmentStart(booking.assignment!.id, day("2026-12-20"), userId)).rejects.toThrow("cancelled");
   });
});
