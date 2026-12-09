import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
   createAssignment,
   createAssignmentWithConfirmation,
   updateAssignmentWithConfirmation,
} from "@/lib/resourceAssignments";
import { assignResourceAction } from "@/app/admin/projects/[projectId]/actions";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ requireCapability: vi.fn(async () => ({ id: 9 })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const proposedStart = date("2026-01-01");
const existing = (percentage: number) => ({
   id: 8, userId: 2, allocationPercentage: percentage,
   startDate: proposedStart, plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE",
});
const current = {
   id: 5, userId: 2, projectId: 4, projectTeamId: null, projectRole: null,
   allocationPercentage: 50, startDate: proposedStart, plannedReleaseDate: null,
   actualReleaseDate: null, status: "ACTIVE", updatedAt: date("2026-01-02"), notes: null,
};

describe("automatic allocation ignores legacy percentage overrides", () => {
   let transactionAllocation: number;
   const tx = {
      projectResourceAssignment: {
         findMany: vi.fn(async () => [existing(transactionAllocation)]),
         findUnique: vi.fn(async () => current),
         create: vi.fn(async () => ({ id: 12 })),
         update: vi.fn(async () => ({ ...current, allocationPercentage: 50 })),
      },
      auditLog: { create: vi.fn(async () => ({ id: 1 })) },
   };

   beforeEach(() => {
      vi.clearAllMocks();
      process.env.SESSION_SECRET = "focused-allocation-confirmation-test-secret";
      transactionAllocation = 70;
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, isActive: true, isSuspended: false, email: null } as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, status: "ACTIVE", name: "Project" } as never);
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue(current as never);
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([existing(70)] as never);
      vi.mocked(prisma.auditLog.create).mockResolvedValue({ id: 1 } as never);
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
   });

   const createInput = {
      projectId: 4, userId: 2, allocationPercentage: 50,
      startDate: proposedStart, assignedByUserId: 9,
   };
   const updateInput = { allocationPercentage: 50 };

   it.each([false, true])("accepts shared membership without an override with confirmed=%s", async (confirmed) => {
      await expect(createAssignmentWithConfirmation({ ...createInput, confirmed, confirmationToken: "legacy-token" })).resolves.toMatchObject({ requiresConfirmation: false });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledOnce();
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ allocationPercentage: 100 }) }));
   });

   it.each([false, true])("ignores manual percentages on edits with confirmed=%s", async (confirmed) => {
      await expect(updateAssignmentWithConfirmation(5, updateInput, confirmed, 9, "legacy-token")).resolves.toMatchObject({ requiresConfirmation: false });
      expect(tx.projectResourceAssignment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ allocationPercentage: 100 }) }));
   });

   it("accepts another membership discovered during creation", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([]);
      await expect(createAssignment({ ...createInput, confirmedMaximumAllocation: 200 })).resolves.toMatchObject({ requiresConfirmation: false });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledOnce();
   });

   it("retains automatic allocation on concurrent assignment edits", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([]);
      await expect(updateAssignmentWithConfirmation(5, updateInput, true, 9)).resolves.toMatchObject({ requiresConfirmation: false });
      expect(tx.projectResourceAssignment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ allocationPercentage: 100 }) }));
   });

   it("allows exactly 100% combined allocation", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([existing(50)] as never);
      transactionAllocation = 50;
      await expect(createAssignmentWithConfirmation({ ...createInput, confirmed: false })).resolves.toMatchObject({ requiresConfirmation: false });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledOnce();
   });

   it("saves the assignment form without a percentage confirmation", async () => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ projectId: "4", teamLeadUserId: "7", userId: "2", allocationPercentage: "50", startDate: "2026-01-01" })) form.set(key, value);
      vi.mocked(prisma.projectTeam.findFirst).mockResolvedValue({ id: 3 } as never);
      vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 3, projectId: 4, active: true, teamLeadUserId: 7 } as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([{ teamLeadUserId: 7 }] as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, status: "ACTIVE", developmentManagerUserId: 20 } as never);
      await expect(assignResourceAction(form)).rejects.toThrow(/REDIRECT:.*assigned/);
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledOnce();
   });
});
