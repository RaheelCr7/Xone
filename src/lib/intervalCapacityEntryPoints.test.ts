import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAssignment, updateAssignmentWithConfirmation } from "@/lib/resourceAssignments";
import { importAssignments, importProjects } from "@/lib/resourceImport";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const conflict = {
   id: 9, userId: 2, projectId: 4, projectTeamId: null, allocationPercentage: 100,
   startDate: date("2026-02-01"), plannedReleaseDate: date("2026-03-01"),
   actualReleaseDate: null, status: "PLANNED",
};

describe("assignment entry points use automatic shares", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      process.env.SESSION_SECRET = "focused-capacity-path-test-secret";
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, username: "person", isActive: true, isSuspended: false } as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, projectCode: "P4", status: "ACTIVE" } as never);
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([conflict] as never);
      vi.mocked(prisma.projectResourceAssignment.findFirst).mockResolvedValue(null);
      const tx = {
         projectResourceAssignment: {
            findMany: vi.fn(async () => [conflict]),
            findUnique: vi.fn(async () => prisma.projectResourceAssignment.findUnique({ where: { id: 1 } })),
            create: vi.fn(async () => ({ id: 12 })), update: vi.fn(async () => ({ id: 1 })),
         }, auditLog: { create: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async operation => (operation as unknown as (db: typeof tx) => Promise<unknown>)(tx) as never);

   });

   const input = {
      projectId: 4, userId: 2, allocationPercentage: 50,
      startDate: date("2026-01-01"), plannedReleaseDate: date("2026-04-01"),
   };

   it("accepts a new project even when an existing assignment overlaps later", async () => {
      await expect(createAssignment(input)).resolves.toMatchObject({ requiresConfirmation: false });
      expect(prisma.$transaction).toHaveBeenCalled();
   });

   it("allows assignment dates to overlap with automatic sharing", async () => {
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({
         ...input, id: 1, status: "ACTIVE", actualReleaseDate: null,
         updatedAt: date("2026-01-02"),
      } as never);
      await expect(updateAssignmentWithConfirmation(1, { plannedReleaseDate: date("2026-04-01") }, false)).resolves.toMatchObject({ requiresConfirmation: false });
      expect(prisma.$transaction).toHaveBeenCalled();
   });

   it("imports an assignment without requiring a manual percentage", async () => {
      // The import resolves people, projects and teams in one batch each.
      vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 2, username: "person" }] as never);
      vi.mocked(prisma.project.findMany).mockResolvedValue([{ id: 4, projectCode: "P4" }] as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([] as never);
      const result = await importAssignments([{
         username: "person", projectCode: "P4", allocation: "50",
         startDate: "2026-01-01", plannedReleaseDate: "2026-04-01",
      }], 11);
      expect(result).toMatchObject({ imported: 1, invalidRows: 0 });
      expect(prisma.$transaction).toHaveBeenCalled();
   });

   it("rejects an ambiguous display-name project manager before creating a project", async () => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.user.findMany).mockResolvedValueOnce([] as never).mockResolvedValueOnce([{ id: 2 }, { id: 3 }] as never);
      const result = await importProjects([{ projectCode: "NEW", name: "New project", projectManager: "Alex" }], 11);
      expect(result).toMatchObject({ imported: 0, invalidRows: 1 });
      expect(result.errors[0].errors.join(" ")).toContain("ambiguous");
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });
});
