import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getResourceScope } from "@/lib/authorization";
import { getAuthorizedProjectGlimpse } from "@/lib/resource/projectGlimpse";
import { glimpseMonths } from "@/lib/projectGlimpse";
import type { UserWithRole } from "@/lib/auth";
vi.mock("@/lib/authorization", () => ({ getResourceScope: vi.fn() }));
const actor = { id: 159 } as UserWithRole;
const months = glimpseMonths(new Date("2026-12-01T00:00:00Z"));
beforeEach(() => { vi.clearAllMocks(); vi.mocked(getResourceScope).mockResolvedValue([159, 64]); });
it("limits the database query to authorized active employees", async () => {
  vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([]);
  expect(await getAuthorizedProjectGlimpse(actor, months)).toEqual([]);
  expect(prisma.projectResourceAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: { in: [159, 64] }, user: { isActive: true }, status: { not: "CANCELLED" } }) }));
});
it("shows a person once per project/month and excludes months after project end", async () => {
  const booking = { id: 1, userId: 64, projectId: 25, status: "ACTIVE", startDate: new Date("2026-12-08"), plannedReleaseDate: null, actualReleaseDate: null, user: { fullName: "Employee", jobTitle: "Software Engineer", role: { name: "Senior Software Engineer" } }, project: { name: "Project", expectedEndDate: new Date("2027-01-31") } };
  vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([booking, { ...booking, id: 2 }] as never);
  const projects = await getAuthorizedProjectGlimpse(actor, months);
  expect(projects[0].cells.map(cell => cell.length)).toEqual([1, 1, 0, 0, 0, 0]);
  expect(projects[0].cells[0][0].role).toBe("Software Engineer");
  const privileged = await getAuthorizedProjectGlimpse({ ...actor, isSuperAdmin: true }, months);
  expect(privileged[0].cells[0][0].role).toBe("Senior Software Engineer");
});
