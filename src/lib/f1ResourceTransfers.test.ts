import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import { cancelScheduledTransfer, changeAssignmentTeamLead, moveResource } from "@/lib/resourceTransfers";
import { cancelScheduledRelease, changeReleaseDate } from "@/lib/resourceReleases";
import { readAllocationConfirmation } from "@/lib/allocationConfirmation";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

type AuditArgs = { data: { action: string; details: string; actorId?: number; targetUserId?: number; category?: string } };
type UpdateArgs = { where: Record<string, unknown>; data: Record<string, unknown> & { plannedReleaseDate: Date; status: string } };
const day = (n: number) => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
const started = day(-30);
const E = day(40);

// Muhammad Sami: Artea (project 4), 100%, Team Lead Saim (7), scoped to team 3.
const source = {
   id: 5, userId: 2, projectId: 4, projectTeamId: 3, teamLeadUserId: 7, projectRole: "Developer",
   allocationPercentage: 100, startDate: started, plannedReleaseDate: null as Date | null, actualReleaseDate: null,
   status: "ACTIVE", updatedAt: day(-1), notes: null, predecessorAssignmentId: null,
};

function setup(over: { current?: object; assignments?: object[]; latest?: object | null; closeCount?: number; targetLead?: number | null; targetProject?: object | null } = {}) {
   const assignments = over.assignments ?? [source];
   vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue((over.current ?? source) as never);
   vi.mocked(prisma.projectResourceAssignment.count).mockResolvedValue(0);
   vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue(assignments as never);
   vi.mocked(prisma.project.findUnique).mockResolvedValue((over.targetProject ?? { id: 9, name: "CB Bank", status: "ACTIVE", developmentManagerUserId: 20 }) as never);
   vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([{ teamLeadUserId: 8 }] as never);
   vi.mocked(prisma.projectTeam.findFirst).mockResolvedValue((over.targetLead === null ? null : { id: 12 }) as never);
   const targetProjectId = (over.targetProject as { id: number } | null | undefined)?.id ?? 9;
   vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 12, projectId: targetProjectId, active: true, teamLeadUserId: 8 } as never);
   vi.mocked(prisma.user.findUnique).mockImplementation((async ({ where }: { where: { id: number } }) => ({ id: where.id, fullName: "Person", email: null, isActive: true, isSuspended: false })) as never);
   const tx = {
      projectResourceAssignment: {
         findUnique: vi.fn(async () => over.latest === undefined ? (over.current ?? source) : over.latest),
         findMany: vi.fn(async () => assignments),
         updateMany: vi.fn<(args: UpdateArgs) => Promise<{ count: number }>>(async () => ({ count: over.closeCount ?? 1 })),
         create: vi.fn(async ({ data }: { data: Record<string, unknown> & { startDate: Date; status: string; plannedReleaseDate?: Date | null } }) => ({ id: 61, ...data })),
      },
      auditLog: { create: vi.fn<(args: AuditArgs) => Promise<{ id: number }>>(async () => ({ id: 1 })) },
   };
   vi.mocked(prisma.$transaction).mockImplementation(async (op) => (op as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
   return tx;
}
const move = { assignmentId: 5, targetProjectId: 9, targetTeamLeadUserId: 8, effectiveDate: E, actorId: 1 };

describe("F1 moving a resource between projects", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      process.env.SESSION_SECRET = "f1-transfer-test-secret";
   });

   it("schedules a future move without touching the old assignment's history", async () => {
      const tx = setup();
      const result = await moveResource(move);
      expect(result.requiresConfirmation).toBe(false);

      // Outgoing assignment: only its end/lifecycle changes. Team Lead, project and allocation are NOT rewritten.
      const close = tx.projectResourceAssignment.updateMany.mock.calls[0][0];
      expect(close.data).toMatchObject({ plannedReleaseDate: E, status: "RELEASE_SCHEDULED" });
      expect(close.data).not.toHaveProperty("teamLeadUserId");
      expect(close.data).not.toHaveProperty("projectId");
      expect(close.data).not.toHaveProperty("allocationPercentage");
      expect(close.where).toMatchObject({ id: 5, status: "ACTIVE", updatedAt: source.updatedAt });

      // Successor: new project + new Team Lead snapshot, starts exactly on the boundary, PLANNED until then.
      const created = tx.projectResourceAssignment.create.mock.calls[0][0].data;
      expect(created).toMatchObject({
         projectId: 9, projectTeamId: 12, teamLeadUserId: 8, predecessorAssignmentId: 5, userId: 2,
         allocationPercentage: 100, status: "PLANNED", startDate: E, projectRole: "Developer",
      });
      expect(created.startDate.getTime()).toBe(close.data.plannedReleaseDate.getTime());
   });

   it("audits actor, target, operation, before and after", async () => {
      const tx = setup();
      await moveResource(move);
      const audit = tx.auditLog.create.mock.calls[0][0].data;
      expect(audit).toMatchObject({ action: "RESOURCE_MOVED", actorId: 1, targetUserId: 2, category: "ADMIN" });
      const details = JSON.parse(audit.details);
      expect(details.operation).toBe("MOVE");
      expect(details.before).toMatchObject({ assignmentId: 5, projectId: 4, teamLeadUserId: 7, allocationPercentage: 100 });
      expect(details.after).toMatchObject({ assignmentId: 61, projectId: 9, teamLeadUserId: 8, allocationPercentage: 100 });
      expect(notify).toHaveBeenCalledWith("RESOURCE_MOVED", expect.objectContaining({ userId: 2 }));
   });

   it("does not treat the boundary day as an overlap (Artea until E, CB Bank from E)", async () => {
      setup();
      await expect(moveResource(move)).resolves.toMatchObject({ requiresConfirmation: false });
   });

   it("uses the same interval capacity: a second assignment overlapping the target starts a reconfirmation", async () => {
      const cfg = { id: 6, userId: 2, projectId: 5, allocationPercentage: 50, startDate: started, plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" };
      const tx = setup({ current: { ...source, allocationPercentage: 50 }, assignments: [{ ...source, allocationPercentage: 50 }, cfg] });
      const result = await moveResource({ ...move, allocationPercentage: 60 });
      expect(result).toMatchObject({ requiresConfirmation: true, overallocation: { wouldBeTotal: 110 } });
      expect(readAllocationConfirmation(result.confirmationToken)?.kind).toBe("MOVE");
      expect(tx.projectResourceAssignment.create).not.toHaveBeenCalled();
      expect(tx.projectResourceAssignment.updateMany).not.toHaveBeenCalled();
   });

   it("catches a later conflict inside the target interval", async () => {
      const laterFullTime = { id: 7, userId: 2, projectId: 5, allocationPercentage: 100, startDate: day(80), plannedReleaseDate: null, actualReleaseDate: null, status: "PLANNED" };
      setup({ assignments: [source, laterFullTime] });
      await expect(moveResource(move)).resolves.toMatchObject({ requiresConfirmation: true, overallocation: { wouldBeTotal: 200 } });
   });

   it("a signed confirmation lets the exact same move proceed, and a changed input does not", async () => {
      const cfg = { id: 6, userId: 2, projectId: 5, allocationPercentage: 50, startDate: started, plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" };
      const tx = setup({ current: { ...source, allocationPercentage: 50 }, assignments: [{ ...source, allocationPercentage: 50 }, cfg] });
      const preview = await moveResource({ ...move, allocationPercentage: 60 });
      const done = await moveResource({ ...move, allocationPercentage: 60, confirmed: true, confirmationToken: preview.confirmationToken });
      expect(done.requiresConfirmation).toBe(false);
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(1);
      const changed = await moveResource({ ...move, allocationPercentage: 70, confirmed: true, confirmationToken: preview.confirmationToken });
      expect(changed.requiresConfirmation).toBe(true);
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(1);
   });

   it("a partial move keeps the remaining share on the old project as a second successor", async () => {
      const tx = setup();
      const result = await moveResource({ ...move, allocationPercentage: 50 });
      expect(result.requiresConfirmation).toBe(false);
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(2);
      const [moved, remainder] = tx.projectResourceAssignment.create.mock.calls.map((c) => c[0].data);
      expect(moved).toMatchObject({ projectId: 9, allocationPercentage: 50, predecessorAssignmentId: 5 });
      expect(remainder).toMatchObject({
         projectId: 4, projectTeamId: 3, teamLeadUserId: 7, predecessorAssignmentId: 5, userId: 2,
         allocationPercentage: 50, status: "PLANNED", startDate: E, projectRole: "Developer", plannedReleaseDate: null,
      });
      expect(result.remainder).toMatchObject({ projectId: 4, allocationPercentage: 50 });
      const audit = JSON.parse(tx.auditLog.create.mock.calls[0][0].data.details);
      expect(audit.after).toMatchObject({ remainderAllocationPercentage: 50 });
   });

   it("a full-share move (or a bigger one) leaves no remainder", async () => {
      const tx = setup();
      await moveResource({ ...move, allocationPercentage: 100 });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(1);
   });

   it("a partial move that ends on the effective day has no remainder to keep", async () => {
      const tx = setup({ assignments: [{ ...source, plannedReleaseDate: E, status: "RELEASE_SCHEDULED" }] });
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...source, plannedReleaseDate: E, status: "RELEASE_SCHEDULED" } as never);
      tx.projectResourceAssignment.findUnique.mockResolvedValue({ ...source, plannedReleaseDate: E, status: "RELEASE_SCHEDULED" } as never);
      await moveResource({ ...move, allocationPercentage: 50 });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(1);
   });

   it("moves that start today create an ACTIVE successor", async () => {
      const tx = setup();
      await moveResource({ ...move, effectiveDate: day(0) });
      expect(tx.projectResourceAssignment.create.mock.calls[0][0].data.status).toBe("ACTIVE");
   });

   it.each([
      ["the same project", { targetProjectId: 4 }, /different project/],
      ["a past effective date", { effectiveDate: day(-3) }, /past/],
      ["a Team Lead who does not lead the target project", {}, /does not lead a team on this project/],
   ])("rejects %s", async (label, override, message) => {
      setup({ targetLead: label.startsWith("a Team Lead") ? null : 12 });
      await expect(moveResource({ ...move, ...override })).rejects.toThrow(message);
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("rejects a target project without complete leadership", async () => {
      setup({ targetProject: { id: 9, name: "Shell", status: "ACTIVE", developmentManagerUserId: null } });
      await expect(moveResource(move)).rejects.toThrow(/leadership is incomplete/);
   });

   it("fails safely if the source changed underneath (concurrency guard)", async () => {
      setup({ closeCount: 0 });
      await expect(moveResource(move)).rejects.toThrow(/changed while scheduling/);
      setup({ latest: { ...source, updatedAt: day(0) } });
      await expect(moveResource(move)).rejects.toThrow(/changed while awaiting confirmation/);
   });

   it("refuses a second revision while one is already scheduled on the same assignment", async () => {
      setup();
      vi.mocked(prisma.projectResourceAssignment.count).mockResolvedValue(1);
      await expect(moveResource(move)).rejects.toThrow(/already has a scheduled move/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("only pulls an already-scheduled release earlier, never later", async () => {
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...source, status: "RELEASE_SCHEDULED", plannedReleaseDate: day(20) } as never);
      setup();
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...source, status: "RELEASE_SCHEDULED", plannedReleaseDate: day(20) } as never);
      await expect(moveResource(move)).rejects.toThrow(/already ends before/);
   });
});

describe("F1 changing the Team Lead inside a project", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      process.env.SESSION_SECRET = "f1-transfer-test-secret";
   });

   const change = { assignmentId: 5, targetTeamLeadUserId: 8, effectiveDate: E, actorId: 1 };

   it("revises ownership as a dated successor and preserves the previous Team Lead", async () => {
      const tx = setup({ targetProject: { id: 4, name: "Artea", status: "ACTIVE", developmentManagerUserId: 20 } });
      await changeAssignmentTeamLead(change);
      const close = tx.projectResourceAssignment.updateMany.mock.calls[0][0];
      expect(close.data).toMatchObject({ plannedReleaseDate: E, status: "RELEASE_SCHEDULED" });
      expect(close.data).not.toHaveProperty("teamLeadUserId");
      const created = tx.projectResourceAssignment.create.mock.calls[0][0].data;
      expect(created).toMatchObject({ projectId: 4, teamLeadUserId: 8, predecessorAssignmentId: 5, startDate: E, allocationPercentage: 100 });
      const audit = tx.auditLog.create.mock.calls[0][0].data;
      expect(audit.action).toBe("RESOURCE_TEAM_LEAD_CHANGED");
      expect(JSON.parse(audit.details)).toMatchObject({ before: { teamLeadUserId: 7 }, after: { teamLeadUserId: 8 } });
      expect(notify).toHaveBeenCalledWith("RESOURCE_TEAM_LEAD_CHANGED", expect.objectContaining({ userId: 2 }));
   });

   it("the successor inherits the original planned release date", async () => {
      const until = day(120);
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...source, plannedReleaseDate: until, status: "RELEASE_SCHEDULED" } as never);
      const tx = setup({ targetProject: { id: 4, name: "Artea", status: "ACTIVE", developmentManagerUserId: 20 } });
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...source, plannedReleaseDate: until, status: "RELEASE_SCHEDULED" } as never);
      tx.projectResourceAssignment.findUnique.mockResolvedValue({ ...source, plannedReleaseDate: until, status: "RELEASE_SCHEDULED" });
      await changeAssignmentTeamLead(change);
      expect(tx.projectResourceAssignment.create.mock.calls[0][0].data.plannedReleaseDate).toEqual(until);
   });

   it("rejects handing the resource to the lead they already have, or to a lead from another project", async () => {
      setup({ targetProject: { id: 4, name: "Artea", status: "ACTIVE", developmentManagerUserId: 20 } });
      await expect(changeAssignmentTeamLead({ ...change, targetTeamLeadUserId: 7 })).rejects.toThrow(/already belongs to that Team Lead/);
      setup({ targetLead: null, targetProject: { id: 4, name: "Artea", status: "ACTIVE", developmentManagerUserId: 20 } });
      await expect(changeAssignmentTeamLead(change)).rejects.toThrow(/does not lead a team on this project/);
   });
});

describe("F1 cancelling a scheduled move / Team Lead change", () => {
   beforeEach(() => vi.clearAllMocks());

   const outgoingRow = { ...source, status: "RELEASE_SCHEDULED", plannedReleaseDate: E, releaseScheduledByUserId: 1 };
   const successorRow = { id: 61, projectId: 9, startDate: E, plannedReleaseDate: null, status: "PLANNED", updatedAt: day(0) };

   function txFor(update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...outgoingRow, ...data }))) {
      const tx = {
         projectResourceAssignment: { updateMany: vi.fn<(args: unknown) => Promise<{ count: number }>>(async () => ({ count: 1 })), update },
         auditLog: { create: vi.fn<(args: AuditArgs) => Promise<{ id: number }>>(async () => ({ id: 1 })) },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (op) => (op as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
      return tx;
   }

   it("cancels the not-yet-started successor and restores the outgoing assignment (history retained)", async () => {
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...outgoingRow, successorAssignments: [successorRow] } as never);
      const tx = txFor();
      await cancelScheduledTransfer(5, 1);
      expect(tx.projectResourceAssignment.updateMany).toHaveBeenCalledWith({ where: { id: 61, status: "PLANNED", updatedAt: successorRow.updatedAt }, data: { status: "CANCELLED" } });
      expect(tx.projectResourceAssignment.update).toHaveBeenCalledWith({ where: { id: 5 }, data: expect.objectContaining({ plannedReleaseDate: null, status: "ACTIVE" }) });
      expect(tx.auditLog.create.mock.calls[0][0].data.action).toBe("RESOURCE_TRANSFER_CANCELLED");
   });

   it("cancels both the moved assignment and the remainder of a partial move", async () => {
      const until = day(120);
      const remainderRow = { ...successorRow, id: 62, projectId: 4, plannedReleaseDate: until };
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...outgoingRow, successorAssignments: [successorRow, remainderRow] } as never);
      const tx = txFor();
      await cancelScheduledTransfer(5, 1);
      expect(tx.projectResourceAssignment.updateMany).toHaveBeenCalledTimes(2);
      expect(tx.projectResourceAssignment.update).toHaveBeenCalledWith({ where: { id: 5 }, data: expect.objectContaining({ plannedReleaseDate: until, status: "RELEASE_SCHEDULED" }) });
   });

   it("a Team Lead change hands back the inherited planned release", async () => {
      const until = day(120);
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...outgoingRow, successorAssignments: [{ ...successorRow, projectId: 4, plannedReleaseDate: until }] } as never);
      const tx = txFor();
      await cancelScheduledTransfer(5, 1);
      expect(tx.projectResourceAssignment.update).toHaveBeenCalledWith({ where: { id: 5 }, data: expect.objectContaining({ plannedReleaseDate: until, status: "RELEASE_SCHEDULED" }) });
   });

   it("refuses once the change has started, or when nothing is scheduled", async () => {
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...outgoingRow, successorAssignments: [{ ...successorRow, startDate: day(-1), status: "ACTIVE" }] } as never);
      await expect(cancelScheduledTransfer(5, 1)).rejects.toThrow(/already started/);
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...outgoingRow, successorAssignments: [] } as never);
      await expect(cancelScheduledTransfer(5, 1)).rejects.toThrow(/no scheduled move/);
   });

   it("a release that belongs to a transfer cannot be cancelled or re-dated on its own", async () => {
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue(outgoingRow as never);
      vi.mocked(prisma.projectResourceAssignment.count).mockResolvedValue(1);
      await expect(cancelScheduledRelease(5, 1)).rejects.toThrow(/Cancel that change instead/);
      await expect(changeReleaseDate(5, { plannedReleaseDate: day(60), changedByUserId: 1 })).rejects.toThrow(/Cancel that change instead/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });
});
