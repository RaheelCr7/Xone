import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import {
   createAssignment,
   createAssignmentWithConfirmation,
   updateAssignmentWithConfirmation,
} from "@/lib/resourceAssignments";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

type AuditArgs = { data: { action: string; details: string; actorId?: number; targetUserId?: number; category?: string } };
const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const future = new Date(Date.now() + 45 * 24 * 3600 * 1000);

function setup(opts: {
   projectDm?: number | null; leaderTeams?: { teamLeadUserId: number }[]; teamForLead?: { id: number } | null;
   lead?: { isActive: boolean; isSuspended: boolean } | null; existing?: object[];
} = {}) {
   const { projectDm = 20, leaderTeams = [{ teamLeadUserId: 7 }], teamForLead = { id: 3 }, lead = { isActive: true, isSuspended: false }, existing = [] } = opts;
   vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, status: "ACTIVE", name: "Artea", developmentManagerUserId: projectDm } as never);
   vi.mocked(prisma.projectTeam.findMany).mockResolvedValue(leaderTeams as never);
   vi.mocked(prisma.projectTeam.findFirst).mockResolvedValue(teamForLead as never);
   vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 3, projectId: 4, active: true, teamLeadUserId: 7 } as never);
   vi.mocked(prisma.user.findUnique).mockImplementation((async ({ where }: { where: { id: number } }) =>
      where.id === 7 ? lead : { id: where.id, isActive: true, isSuspended: false, email: null }) as never);
   vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue(existing as never);
   const tx = {
      projectResourceAssignment: {
         findMany: vi.fn(async () => existing),
         create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 60, ...data })),
      },
      auditLog: { create: vi.fn<(args: AuditArgs) => Promise<{ id: number }>>(async () => ({ id: 1 })) },
   };
   vi.mocked(prisma.$transaction).mockImplementation(async (op) => (op as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
   return tx;
}
const base = { projectId: 4, userId: 2, allocationPercentage: 100, assignedByUserId: 9, startDate: d("2026-09-01") };

describe("F1 assignments carry a valid project Team Lead", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      process.env.SESSION_SECRET = "f1-assignment-test-secret";
   });

   it("assigns a resource to a valid project Team Lead and snapshots the lead on the assignment", async () => {
      const tx = setup();
      await createAssignment({ ...base, teamLeadUserId: 7, requireTeamLead: true, projectRole: "Developer" });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ projectId: 4, projectTeamId: 3, teamLeadUserId: 7, projectRole: "Developer" }) });
      const audit = tx.auditLog.create.mock.calls[0][0].data;
      expect(audit).toMatchObject({ action: "RESOURCE_ASSIGNED", targetUserId: 2 });
      expect(audit.details).toContain('"teamLeadUserId":7');
   });

   it("rejects a Team Lead who does not lead a team on THIS project (no Artea resource -> CFG lead)", async () => {
      setup({ teamForLead: null });
      await expect(createAssignment({ ...base, teamLeadUserId: 99, requireTeamLead: true })).rejects.toThrow(/does not lead a team on this project/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("rejects an inactive or suspended Team Lead", async () => {
      setup({ lead: { isActive: false, isSuspended: false } });
      await expect(createAssignment({ ...base, teamLeadUserId: 7, requireTeamLead: true })).rejects.toThrow(/Team Lead must be an active user/);
      setup({ lead: { isActive: true, isSuspended: true } });
      await expect(createAssignment({ ...base, teamLeadUserId: 7, requireTeamLead: true })).rejects.toThrow(/Team Lead must be an active user/);
   });

   it("requires a Team Lead on the admin path and a fully-led project", async () => {
      setup();
      await expect(createAssignment({ ...base, requireTeamLead: true })).rejects.toThrow(/Choose the Team Lead/);
      setup({ projectDm: null });
      await expect(createAssignment({ ...base, teamLeadUserId: 7, requireTeamLead: true })).rejects.toThrow(/leadership is incomplete/);
      setup({ leaderTeams: [] });
      await expect(createAssignment({ ...base, teamLeadUserId: 7, requireTeamLead: true })).rejects.toThrow(/at least one Team Lead/);
   });

   it("keeps the legacy no-team path working for imports (snapshot stays empty)", async () => {
      const tx = setup();
      await createAssignment(base);
      expect(tx.projectResourceAssignment.create.mock.calls[0][0].data).toMatchObject({ teamLeadUserId: null, projectTeamId: null });
   });

   it("schedules a future assignment as PLANNED with its planned release and a distinct audit/notification", async () => {
      const tx = setup();
      const until = new Date(future.getTime() + 60 * 24 * 3600 * 1000);
      await createAssignment({ ...base, startDate: future, plannedReleaseDate: until, teamLeadUserId: 7, requireTeamLead: true, future: true });
      expect(tx.projectResourceAssignment.create.mock.calls[0][0].data).toMatchObject({ status: "PLANNED", plannedReleaseDate: until });
      expect(tx.auditLog.create.mock.calls[0][0].data.action).toBe("RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED");
      expect(notify).toHaveBeenCalledWith("RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED", expect.objectContaining({ userId: 2 }));
   });

   it("allows a shared resource up to 100% without confirmation and demands it above 100%", async () => {
      const artea = { id: 8, userId: 2, allocationPercentage: 60, startDate: d("2026-08-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" };
      const tx = setup({ existing: [artea] });
      await expect(createAssignmentWithConfirmation({ ...base, allocationPercentage: 40, teamLeadUserId: 7, requireTeamLead: true, confirmed: false })).resolves.toMatchObject({ requiresConfirmation: false });
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(1);
      const overloaded = await createAssignmentWithConfirmation({ ...base, allocationPercentage: 50, teamLeadUserId: 7, requireTeamLead: true, confirmed: false });
      expect(overloaded).toMatchObject({ requiresConfirmation: true, overallocation: { wouldBeTotal: 110 } });
      expect(overloaded.confirmationToken).toBeTruthy();
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledTimes(1);
   });

   it("does not let an edit overwrite an owned team (history must survive); a legacy null team may be set once", async () => {
      const current = { id: 5, userId: 2, projectId: 4, projectTeamId: 3, teamLeadUserId: 7, allocationPercentage: 50, startDate: d("2026-08-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", updatedAt: d("2026-08-02"), projectRole: null, notes: null };
      const tx = setup();
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue(current as never);
      await expect(updateAssignmentWithConfirmation(5, { projectTeamId: 4 }, false, 9)).rejects.toThrow(/effective date/);
      expect(prisma.$transaction).not.toHaveBeenCalled();

      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ ...current, projectTeamId: null, teamLeadUserId: null } as never);
      (tx as unknown as { projectResourceAssignment: Record<string, unknown> }).projectResourceAssignment.findUnique = vi.fn(async () => ({ ...current, projectTeamId: null, teamLeadUserId: null }));
      (tx as unknown as { projectResourceAssignment: Record<string, unknown> }).projectResourceAssignment.update = vi.fn(async ({ data }: { data: object }) => ({ ...current, ...data }));
      await updateAssignmentWithConfirmation(5, { projectTeamId: 3 }, false, 9);
      const update = (tx.projectResourceAssignment as unknown as { update: { mock: { calls: { data: unknown }[][] } } }).update;
      expect(update.mock.calls[0][0].data).toMatchObject({ projectTeamId: 3, teamLeadUserId: 7 });
   });
});
