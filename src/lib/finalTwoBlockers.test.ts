import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
   createAssignment,
   createAssignmentWithConfirmation,
   updateAssignmentWithConfirmation,
} from "@/lib/resourceAssignments";
import { approvedAllocationMaximum, readAllocationConfirmation } from "@/lib/allocationConfirmation";
import { assignResourceAction } from "@/app/admin/projects/[projectId]/actions";
import { bulkTransfer } from "@/lib/resourceBulk";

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

describe("amount-bound direct over-allocation confirmation", () => {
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

   it.each([
      ["stable", 70, 120, true],
      ["improved", 60, 110, true],
      ["worsened", 100, 150, false],
   ] as const)("create: %s transactional capacity is checked against the 120%% approval", async (_case, concurrent, maximum, succeeds) => {
      const preview = await createAssignmentWithConfirmation({ ...createInput, confirmed: false });
      expect(preview).toMatchObject({ requiresConfirmation: true, overallocation: { wouldBeTotal: 120 } });
      expect(preview.confirmationToken).toBeTruthy();
      transactionAllocation = concurrent;
      const result = await createAssignmentWithConfirmation({ ...createInput, confirmed: true, confirmationToken: preview.confirmationToken });
      if (succeeds) {
         expect(result).toMatchObject({ requiresConfirmation: false, assignment: { id: 12 } });
         expect(tx.projectResourceAssignment.create).toHaveBeenCalledOnce();
      } else {
         expect(result).toMatchObject({ code: "ALLOCATION_CHANGED_RECONFIRM", requiresConfirmation: true, overallocation: { wouldBeTotal: maximum } });
         expect(result.confirmationToken).not.toBe(preview.confirmationToken);
         expect(tx.projectResourceAssignment.create).not.toHaveBeenCalled();
      }
   });

   it.each([
      ["stable", 70, 120, true],
      ["improved", 60, 110, true],
      ["worsened", 100, 150, false],
   ] as const)("update: %s transactional capacity is checked against the 120%% approval", async (_case, concurrent, maximum, succeeds) => {
      const preview = await updateAssignmentWithConfirmation(5, updateInput, false, 9);
      expect(preview).toMatchObject({ requiresConfirmation: true, overallocation: { wouldBeTotal: 120 } });
      transactionAllocation = concurrent;
      const result = await updateAssignmentWithConfirmation(5, updateInput, true, 9, preview.confirmationToken);
      if (succeeds) {
         expect(result).toMatchObject({ requiresConfirmation: false, assignment: { id: 5 } });
         expect(tx.projectResourceAssignment.update).toHaveBeenCalledOnce();
      } else {
         expect(result).toMatchObject({ code: "ALLOCATION_CHANGED_RECONFIRM", requiresConfirmation: true, overallocation: { wouldBeTotal: maximum } });
         expect(tx.projectResourceAssignment.update).not.toHaveBeenCalled();
      }
   });

   it("rejects an overload discovered only inside create's transaction without confirmation", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([]);
      transactionAllocation = 70;
      await expect(createAssignment(createInput)).rejects.toThrow("Overallocation requires explicit confirmation (120%)");
      expect(tx.projectResourceAssignment.create).not.toHaveBeenCalled();
   });

   it("rejects an overload discovered only inside update's transaction without confirmation", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([]);
      transactionAllocation = 70;
      await expect(updateAssignmentWithConfirmation(5, updateInput, false, 9)).rejects.toThrow("Overallocation requires explicit confirmation (120%)");
      expect(tx.projectResourceAssignment.update).not.toHaveBeenCalled();
   });

   it("rejects a changed token, actor, or input rather than trusting a client maximum", async () => {
      const preview = await createAssignmentWithConfirmation({ ...createInput, confirmed: false });
      const token = preview.confirmationToken!;
      const payload = readAllocationConfirmation(token)!;
      expect(payload.maximumAllocation).toBe(120);
      expect(approvedAllocationMaximum(token, { kind: "CREATE", actorId: 10, subjectId: 4, input: payload.input })).toBeNull();
      expect(readAllocationConfirmation(`${token[0] === "A" ? "B" : "A"}${token.slice(1)}`)).toBeNull();
      const result = await createAssignmentWithConfirmation({ ...createInput, allocationPercentage: 60, confirmed: true, confirmationToken: token });
      expect(result).toMatchObject({ code: "ALLOCATION_CHANGED_RECONFIRM", requiresConfirmation: true });
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("carries the signed preview through the assignment form without trusting a client maximum", async () => {
      const initial = new FormData();
      for (const [key, value] of Object.entries({
         projectId: "4", teamLeadUserId: "7", userId: "2", projectRole: "Engineer",
         allocationPercentage: "50", startDate: "2026-01-01", notes: "Keep the original details",
      })) initial.set(key, value);
      // F1: the admin assignment form names the responsible Team Lead of a fully-led project.
      vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 3, projectId: 4, active: true, teamLeadUserId: 7 } as never);
      vi.mocked(prisma.projectTeam.findFirst).mockResolvedValue({ id: 3 } as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([{ teamLeadUserId: 7 }] as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, status: "ACTIVE", developmentManagerUserId: 20 } as never);
      let previewUrl = "";
      try { await assignResourceAction(initial); } catch (error) { previewUrl = (error as Error).message.replace(/^REDIRECT:/, ""); }
      expect(previewUrl).toContain("confirmAllocation=1");
      const token = new URL(previewUrl, "http://localhost").searchParams.get("confirmationToken");
      expect(readAllocationConfirmation(token ?? undefined)?.maximumAllocation).toBe(120);

      const confirmation = new FormData();
      confirmation.set("projectId", "4");
      confirmation.set("confirmed", "true");
      confirmation.set("confirmationToken", token!);
      await expect(assignResourceAction(confirmation)).rejects.toThrow("REDIRECT:/admin/projects/4?assigned=1");
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledWith(expect.objectContaining({
         data: expect.objectContaining({ projectTeamId: 3, teamLeadUserId: 7, projectRole: "Engineer", notes: "Keep the original details" }),
      }));
   });

   it("keeps bulk transfer blocked when another assignment starts later in its target interval", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([current] as never);
      tx.projectResourceAssignment.findMany.mockResolvedValueOnce([
         current,
         { ...existing(100), startDate: date("2026-03-01") },
      ]);
      const result = await bulkTransfer({
         assignmentIds: [5], targetProjectId: 4, targetStartDate: date("2026-02-01"),
         targetAllocation: 50, transferredByUserId: 9,
      });
      expect(result).toMatchObject({ transferred: 0, failed: [{ assignmentId: 5, reason: expect.stringContaining("150%") }] });
      expect(tx.projectResourceAssignment.create).not.toHaveBeenCalled();
   });
});
