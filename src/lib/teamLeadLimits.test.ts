import { beforeEach, describe, expect, it, vi } from "vitest";
// Leadership capacity is integration-tested separately; these unit harnesses isolate their original command rules.
vi.mock("@/lib/project/leadershipAllocations", () => ({ syncLeadershipAllocations: vi.fn(async () => undefined) }));
import { prisma } from "@/lib/prisma";
import { createTeam, updateTeam } from "@/lib/resourceTeams";
import { createProject, updateProject } from "@/lib/resourceProjects";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

type AuditArgs = { data: { action: string; details: string; actorId?: number; targetUserId?: number; category?: string } };
interface Harness {
   users: Record<number, { fullName: string; isActive: boolean; isSuspended: boolean }>;
   activeTeams: { id?: number; teamLeadUserId: number | null }[];
   dormantTeam: { id: number; name: string; description: string | null } | null;
   openAssignments: number;
   project: { status: string; developmentManagerUserId: number | null };
}

function setup(over: Partial<Harness> = {}) {
   const h: Harness = {
      users: { 1: { fullName: "Lead One", isActive: true, isSuspended: false }, 2: { fullName: "Lead Two", isActive: true, isSuspended: false }, 3: { fullName: "Dev Manager", isActive: true, isSuspended: false } },
      activeTeams: [], dormantTeam: null, openAssignments: 0, project: { status: "ACTIVE", developmentManagerUserId: 3 }, ...over,
   };
   const tx = {
      $queryRaw: vi.fn(async () => []),
      project: {
         findUnique: vi.fn(async () => h.project),
         create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 50, ...data })),
         update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 3, ...data })),
      },
      projectTeam: {
         findMany: vi.fn(async () => h.activeTeams),
         findFirst: vi.fn(async () => h.dormantTeam),
         findUnique: vi.fn(async () => ({ id: 9, projectId: 3, name: "T", description: null, active: true, teamLeadUserId: 1 })),
         create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 100, ...data })),
         update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 9, teamLeadUserId: 1, active: true, name: "T", ...data })),
      },
      user: { findUnique: vi.fn(async ({ where }: { where: { id: number } }) => h.users[where.id] ?? null) },
      projectResourceAssignment: { count: vi.fn(async () => h.openAssignments) },
      projectDevelopmentManagerPeriod: { create: vi.fn<(args: unknown) => Promise<{ id: number }>>(async () => ({ id: 1 })), updateMany: vi.fn<(args: unknown) => Promise<{ count: number }>>(async () => ({ count: 1 })) },
      auditLog: { create: vi.fn<(args: AuditArgs) => Promise<{ id: number }>>(async () => ({ id: 1 })) },
   };
   vi.mocked(prisma.$transaction).mockImplementation(async (op) => (op as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
   return { h, tx };
}
const leads = (...ids: number[]) => ids.map((teamLeadUserId) => ({ teamLeadUserId }));

describe("F1 Team Lead limits (service layer, not just the UI)", () => {
   beforeEach(() => vi.clearAllMocks());

   it("accepts the first Team Lead and audits before/after", async () => {
      const { tx } = setup();
      const team = await createTeam({ projectId: 3, name: "Lead One team", teamLeadUserId: 1, actorId: 9 });
      expect(team).toMatchObject({ teamLeadUserId: 1, active: true });
      const audit = tx.auditLog.create.mock.calls[0][0].data;
      expect(audit).toMatchObject({ action: "PROJECT_TEAM_LEAD_ADDED", actorId: 9, targetUserId: 1 });
      expect(JSON.parse(audit.details)).toMatchObject({ before: { teamLeadIds: [] }, after: { teamLeadIds: [1] } });
   });

   it("accepts a fifth Team Lead but rejects a sixth", async () => {
      setup({ users: { 5: { fullName: "Five", isActive: true, isSuspended: false }, 6: { fullName: "Six", isActive: true, isSuspended: false } }, activeTeams: leads(11, 12, 13, 14) });
      await expect(createTeam({ projectId: 3, name: "Five", teamLeadUserId: 5 })).resolves.toMatchObject({ teamLeadUserId: 5 });
      const { tx } = setup({ users: { 6: { fullName: "Six", isActive: true, isSuspended: false } }, activeTeams: leads(11, 12, 13, 14, 15) });
      await expect(createTeam({ projectId: 3, name: "Six", teamLeadUserId: 6 })).rejects.toThrow(/at most 5 Team Leads/);
      expect(tx.projectTeam.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
   });

   it("rejects inactive and suspended users as Team Lead", async () => {
      setup({ users: { 1: { fullName: "Gone", isActive: false, isSuspended: false } } });
      await expect(createTeam({ projectId: 3, name: "x", teamLeadUserId: 1 })).rejects.toThrow(/active user/);
      setup({ users: { 1: { fullName: "Held", isActive: true, isSuspended: true } } });
      await expect(createTeam({ projectId: 3, name: "x", teamLeadUserId: 1 })).rejects.toThrow(/active user/);
   });

   it("rejects a duplicate lead and a team with no lead", async () => {
      setup({ activeTeams: leads(1) });
      await expect(createTeam({ projectId: 3, name: "dup", teamLeadUserId: 1 })).rejects.toThrow(/already a Team Lead/);
      await expect(createTeam({ projectId: 3, name: "none", teamLeadUserId: null })).rejects.toThrow(/Team Lead is required/);
   });

   it("re-activates a dormant team of the same lead instead of creating a second slot", async () => {
      const { tx } = setup({ dormantTeam: { id: 77, name: "Old team", description: null } });
      await createTeam({ projectId: 3, name: "", teamLeadUserId: 1 });
      expect(tx.projectTeam.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 77 }, data: expect.objectContaining({ active: true }) }));
      expect(tx.projectTeam.create).not.toHaveBeenCalled();
   });

   it("cannot remove or replace a Team Lead who still owns open assignments", async () => {
      setup({ openAssignments: 2, activeTeams: leads(2) });
      await expect(updateTeam(9, { active: false })).rejects.toThrow(/2 open assignment/);
      await expect(updateTeam(9, { teamLeadUserId: 2 })).rejects.toThrow(/open assignment/);
   });

   it("cannot remove the last Team Lead of an ACTIVE project, but can remove one of two", async () => {
      setup({ activeTeams: [] });
      await expect(updateTeam(9, { active: false })).rejects.toThrow(/at least one Team Lead/);
      const { tx } = setup({ activeTeams: leads(2) });
      await expect(updateTeam(9, { active: false }, 9)).resolves.toMatchObject({ active: false });
      expect(JSON.parse(tx.auditLog.create.mock.calls[0][0].data.details)).toMatchObject({ before: { active: true }, after: { active: false } });
      expect(tx.auditLog.create.mock.calls[0][0].data.action).toBe("PROJECT_TEAM_LEAD_REMOVED");
   });

   it("name-only edits do not need any leadership check", async () => {
      const { tx } = setup({ openAssignments: 5 });
      await expect(updateTeam(9, { name: "Renamed" })).resolves.toMatchObject({ name: "Renamed" });
      expect(tx.projectResourceAssignment.count).not.toHaveBeenCalled();
   });
});

describe("F1 Development Manager and project readiness", () => {
   beforeEach(() => vi.clearAllMocks());

   it("creates a project as PLANNED (setup) without full leadership", async () => {
      const { tx } = setup();
      await createProject({ projectCode: "P1", name: "Plan" });
      expect(tx.project.create.mock.calls[0][0].data.status).toBe("PLANNED");
   });

   it("creates an ACTIVE project only with a Development Manager and a Team Lead, opening the DM history", async () => {
      const { tx } = setup();
      await createProject({ projectCode: "P2", name: "Live", developmentManagerUserId: 3, initialTeamLeadUserIds: [1, 2], createdBy: 9 });
      expect(tx.project.create.mock.calls[0][0].data).toMatchObject({ status: "ACTIVE", developmentManagerUserId: 3 });
      expect(tx.projectDevelopmentManagerPeriod.create).toHaveBeenCalledWith({ data: expect.objectContaining({ projectId: 50, userId: 3 }) });
      expect(tx.projectTeam.create).toHaveBeenCalledTimes(2);
   });

   it("rejects an inactive Development Manager on create", async () => {
      setup({ users: { 3: { fullName: "Gone", isActive: false, isSuspended: false } } });
      await expect(createProject({ projectCode: "P3", name: "x", developmentManagerUserId: 3 })).rejects.toThrow(/Development Manager must be an active user/);
   });

   it("refuses to activate a project without a Development Manager or Team Lead", async () => {
      setup({ project: { status: "PLANNED", developmentManagerUserId: null }, activeTeams: leads(1) });
      await expect(updateProject(3, { status: "ACTIVE" })).rejects.toThrow(/needs a Development Manager/);
      setup({ project: { status: "PLANNED", developmentManagerUserId: 3 }, activeTeams: [] });
      await expect(updateProject(3, { status: "ACTIVE" })).rejects.toThrow(/at least one Team Lead/);
      const { tx } = setup({ project: { status: "PLANNED", developmentManagerUserId: 3 }, activeTeams: leads(1) });
      await expect(updateProject(3, { status: "ACTIVE" })).resolves.toBeTruthy();
      expect(tx.project.update).toHaveBeenCalled();
   });

   it("never leaves an ACTIVE project without its (single) Development Manager", async () => {
      setup({ project: { status: "ACTIVE", developmentManagerUserId: 3 }, activeTeams: leads(1) });
      await expect(updateProject(3, { developmentManagerUserId: null })).rejects.toThrow(/exactly one Development Manager/);
   });

   it("changing the Development Manager closes the old period, opens a new one and audits before/after", async () => {
      const { tx } = setup({ users: { 3: { fullName: "Old", isActive: true, isSuspended: false }, 4: { fullName: "New", isActive: true, isSuspended: false } }, activeTeams: leads(1) });
      await updateProject(3, { developmentManagerUserId: 4 }, 9);
      expect(tx.projectDevelopmentManagerPeriod.updateMany).toHaveBeenCalledWith({ where: { projectId: 3, effectiveTo: null }, data: { effectiveTo: expect.any(Date) } });
      expect(tx.projectDevelopmentManagerPeriod.create).toHaveBeenCalledWith({ data: expect.objectContaining({ projectId: 3, userId: 4, changedByUserId: 9 }) });
      const dmAudit = tx.auditLog.create.mock.calls.map((call) => call[0].data).find((row) => row.action === "PROJECT_DEVELOPMENT_MANAGER_CHANGED");
      expect(JSON.parse(dmAudit!.details)).toEqual({ projectId: 3, before: { developmentManagerUserId: 3 }, after: { developmentManagerUserId: 4 } });
   });

   it("re-saving the same Development Manager does not churn history; an inactive one is rejected", async () => {
      const { tx } = setup({ activeTeams: leads(1) });
      await updateProject(3, { developmentManagerUserId: 3 });
      expect(tx.projectDevelopmentManagerPeriod.create).not.toHaveBeenCalled();
      setup({ users: { 4: { fullName: "Gone", isActive: false, isSuspended: false } } });
      await expect(updateProject(3, { developmentManagerUserId: 4 })).rejects.toThrow(/active user/);
   });

   it("an ordinary edit does not touch leadership at all", async () => {
      const { tx } = setup();
      await updateProject(3, { name: "Revised" }, 9);
      expect(tx.$queryRaw).not.toHaveBeenCalled();
      expect(tx.projectDevelopmentManagerPeriod.create).not.toHaveBeenCalled();
   });
});
