import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { getMyProjects, getProjectViewForActor } from "@/lib/projectAccess";

vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: UserWithRole, capability: string) => user.isSuperAdmin === true || (user.adminRole as Record<string, boolean> | null)?.[capability] === true),
}));

const actor = (id: number, caps: Record<string, boolean> = {}) => ({ id, fullName: `User ${id}`, isSuperAdmin: false, adminRole: Object.keys(caps).length ? caps : null }) as unknown as UserWithRole;
const day = (n: number) => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x; };

const project = {
   id: 4, projectCode: "ARTEA", name: "Artea", clientName: "Artea Bank", status: "ACTIVE", startDate: null, expectedEndDate: null,
   developmentManagerUserId: 30, developmentManager: { id: 30, fullName: "Dev Manager" },
   teams: [
      { id: 5, teamLeadUserId: 11, teamLead: { id: 11, fullName: "Saim Ahmed" } },
      { id: 6, teamLeadUserId: 12, teamLead: { id: 12, fullName: "Rizwan", role: { name: "Tech Lead" } } },
   ],
};
const row = (id: number, userId: number, name: string, leadId: number, teamId: number, lead: string, over: object = {}) => ({
   id, userId, projectId: 4, projectTeamId: teamId, teamLeadUserId: leadId, projectRole: "Developer", allocationPercentage: 100,
   startDate: day(-10), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE",
   user: { id: userId, fullName: name, role: { name: "Developer" } }, teamLead: { id: leadId, fullName: lead },
   projectTeam: { teamLead: { id: leadId, fullName: lead } }, successorAssignments: [], ...over,
});
const rows = [
   row(1, 1, "Muhammad Sami", 11, 5, "Saim Ahmed"),
   row(2, 2, "Abdul Rafay", 12, 6, "Rizwan"),
   row(3, 3, "Other Dev", 11, 5, "Saim Ahmed"),
];

function seed(orgOverride: object[] = []) {
   vi.mocked(prisma.project.findUnique).mockResolvedValue(project as never);
   vi.mocked(prisma.projectResourceAssignment.findMany).mockImplementation((async (args: { where: { projectId?: number; userId?: unknown } }) =>
      args.where.projectId !== undefined ? rows : orgOverride) as never);
}
const names = (view: NonNullable<Awaited<ReturnType<typeof getProjectViewForActor>>>) => view.assignments.map((a) => a.fullName);

describe("F1 visibility by relationship", () => {
   beforeEach(() => { vi.clearAllMocks(); seed(); });

   it("Employee sees the project roster while detailed assignment rows remain personal", async () => {
      const view = (await getProjectViewForActor(actor(1), 4))!;
      expect(view.scope).toEqual({ fullProject: false, teamScope: false, selfOnly: true });
      expect(names(view)).toEqual(["Muhammad Sami"]);
      expect(view.developmentManager?.fullName).toBe("Dev Manager");
      expect(view.assignments[0]).toMatchObject({ teamLeadName: "Saim Ahmed", allocationPercentage: 100 });
      expect(view.teamLeads).toEqual([]);
      expect(view.people.map(person => person.fullName)).toEqual(expect.arrayContaining(["Abdul Rafay", "Other Dev", "Rizwan"]));
      expect(view.people.find(person => person.fullName === "Rizwan")?.roleName).toBe("Tech Lead");
      expect(view.people.every(person => person.allocationPercentage === null)).toBe(true);
   });

   it("an unrelated Employee gets nothing", async () => {
      expect(await getProjectViewForActor(actor(99), 4)).toBeNull();
   });

   it("Team Lead sees every resource on their project, including other teams", async () => {
      const view = (await getProjectViewForActor(actor(11), 4))!;
      expect(view.scope.fullProject).toBe(true);
      expect(names(view).sort()).toEqual(["Abdul Rafay", "Muhammad Sami", "Other Dev"]);
      expect(view.teamLeads.map((lead) => lead.fullName)).toEqual(["Saim Ahmed", "Rizwan"]);
      expect(view.people).toHaveLength(6);
      expect(view.people.map(p => p.fullName)).toContain("Dev Manager");
      expect(view.teamLeads.find(lead => lead.userId === 12)?.roleName).toBe("Tech Lead");
      expect(view.people.find(person => person.userId === 12)?.roleName).toBe("Tech Lead");
   });

   it("includes named PM, delivery manager and project head in the unique roster", async () => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ ...project,
         projectManagerUserId: 40, projectManager: { id: 40, fullName: "Project Manager" },
         deliveryManagerUserId: 41, deliveryManager: { id: 41, fullName: "Delivery Manager" },
         hopUserId: 42, hop: { id: 42, fullName: "Project Head" },
      } as never);
      const view = (await getProjectViewForActor(actor(11), 4))!;
      expect(view.peopleCount).toBe(9);
      expect(view.people).toContainEqual({ userId: 40, fullName: "Project Manager", roleName: "Role not set", roles: ["Project Manager"], allocationPercentage: null });
      expect(view.people).toContainEqual({ userId: 41, fullName: "Delivery Manager", roleName: "Role not set", roles: ["Delivery Manager"], allocationPercentage: null });
      expect(view.people).toContainEqual({ userId: 42, fullName: "Project Head", roleName: "Role not set", roles: ["Head of Program"], allocationPercentage: null });
   });

   it("shows someone who is both lead and resource once with both roles", async () => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ ...project, teams: [{ id: 5, teamLeadUserId: 1, teamLead: { id: 1, fullName: "Muhammad Sami" } }] } as never);
      const view = (await getProjectViewForActor(actor(1), 4))!;
      expect(view.people.filter(p => p.userId === 1)).toEqual([{ userId: 1, fullName: "Muhammad Sami", roleName: "Developer", roles: ["Team Lead", "Developer"], allocationPercentage: 100 }]);
      expect(view.people).toHaveLength(4);
   });

   it("Development Manager sees the entire project", async () => {
      const view = (await getProjectViewForActor(actor(30), 4))!;
      expect(view.scope.fullProject).toBe(true);
      expect(names(view).sort()).toEqual(["Abdul Rafay", "Muhammad Sami", "Other Dev"]);
      expect(view.teamLeads).toHaveLength(2);
   });

   it.each(["projectManagerUserId", "deliveryManagerUserId", "hopUserId"])("a named %s can open their project without an extra resource assignment", async (field) => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ ...project, [field]: 77 } as never);
      const view = await getProjectViewForActor(actor(77), 4);
      expect(view?.scope.fullProject).toBe(true);
      expect(view?.peopleCount).toBe(7);
   });

   it("Management with organization-wide resource visibility sees the whole project without being on it", async () => {
      const view = (await getProjectViewForActor(actor(50, { canViewAllResources: true }), 4))!;
      expect(names(view)).toHaveLength(3);
      expect((await getProjectViewForActor(actor(51, { canViewProjects: true }), 4))!.scope.fullProject).toBe(true);
   });

   it("a mere Team Lead capability such as request creation does not grant project-wide visibility", async () => {
      expect(await getProjectViewForActor(actor(77, { canCreateRequest: true, canViewResources: true }), 4)).toBeNull();
   });

   it("derives the Shared indicator from effective assignments only", async () => {
      const cfg = { id: 9, userId: 1, projectId: 7, allocationPercentage: 50, startDate: day(-5), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" };
      const artea = { ...cfg, id: 1, projectId: 4 };
      seed([artea, cfg, { id: 2, userId: 2, projectId: 4, allocationPercentage: 100, startDate: day(-5), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" }]);
      const view = (await getProjectViewForActor(actor(30), 4))!;
      expect(view.assignments.find((a) => a.userId === 1)?.isShared).toBe(true);
      expect(view.assignments.find((a) => a.userId === 2)?.isShared).toBe(false);
   });

   it("marks future assignments and successors", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockImplementation((async (args: { where: { projectId?: number } }) =>
         args.where.projectId !== undefined
            ? [row(4, 1, "Muhammad Sami", 11, 5, "Saim Ahmed", { startDate: day(20), status: "PLANNED" }), row(1, 1, "Muhammad Sami", 11, 5, "Saim Ahmed", { plannedReleaseDate: day(20), status: "RELEASE_SCHEDULED", successorAssignments: [{ projectId: 9, startDate: day(20) }] })]
            : []) as never);
      const view = (await getProjectViewForActor(actor(30), 4))!;
      expect(view.assignments.find((a) => a.assignmentId === 4)).toMatchObject({ isFuture: true });
      expect(view.assignments.find((a) => a.assignmentId === 1)?.continuesTo).toMatchObject({ projectId: 9 });
   });
});

describe("F1 My project(s)", () => {
   beforeEach(() => vi.clearAllMocks());

   it("excludes released and expired projects while keeping current and upcoming assignments", async () => {
      const projectRef = { id: 4, projectCode: "ARTEA", name: "Artea", status: "ACTIVE", expectedEndDate: null, developmentManager: null };
      const own = (id: number, over: object = {}) => ({ ...row(id, 1, "Person", 11, 5, "Lead"), projectId: id, project: { ...projectRef, id }, ...over });
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([
         own(1, { status: "RELEASED", actualReleaseDate: day(-1) }),
         own(2, { plannedReleaseDate: day(-1) }),
         own(3),
         own(4, { status: "PLANNED", startDate: day(10) }),
         own(5, { project: { ...projectRef, id: 5, expectedEndDate: day(-2) } }),
      ] as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([]);
      vi.mocked(prisma.project.findMany).mockResolvedValue([]);
      const mine = await getMyProjects(actor(1));
      expect(mine.map(p => p.projectId).sort()).toEqual([3, 4]);
      expect(mine.flatMap(p => p.myAssignments).map(a => a.assignmentId).sort()).toEqual([3, 4]);
   });

   it("lists each project once with the viewer's relationship(s) and own assignment details", async () => {
      const projectRef = { id: 4, projectCode: "ARTEA", name: "Artea", status: "ACTIVE", developmentManager: { fullName: "Dev Manager" } };
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([{
         id: 1, projectId: 4, project: projectRef, teamLead: { fullName: "Saim Ahmed" }, projectTeam: null, projectRole: "Developer",
         allocationPercentage: 60, startDate: day(-10), plannedReleaseDate: day(50), status: "ACTIVE",
      }] as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([{ id: 5, project: projectRef }] as never);
      vi.mocked(prisma.project.findMany).mockResolvedValue([] as never);
      const mine = await getMyProjects(actor(1));
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ name: "Artea", developmentManagerName: "Dev Manager", relations: ["RESOURCE", "TEAM_LEAD"] });
      expect(mine[0].myAssignments[0]).toMatchObject({ allocationPercentage: 100, teamLeadName: "Saim Ahmed", status: "ACTIVE" });
   });
   it("shows project team leads for a Development Manager booking without mislabelling it as a resource", async () => {
      const projectRef = { ...project, teams: project.teams };
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([{
         id: 9, projectId: 4, project: projectRef, isLeadershipBooking: true, teamLead: null, projectTeam: null,
         projectRole: "Development Manager", allocationPercentage: 100, startDate: day(-1), plannedReleaseDate: null, status: "ACTIVE",
      }] as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.project.findMany).mockResolvedValue([projectRef] as never);
      const mine = await getMyProjects({ ...actor(30), role: { name: "Tech Lead" } } as UserWithRole);
      expect(mine[0].employeeRole).toBe("Tech Lead");
      expect(mine[0].teamLeadRoles).toContainEqual({ fullName: "Rizwan", roleName: "Tech Lead" });
      expect(mine[0].teamLeadNames).toEqual(["Saim Ahmed", "Rizwan"]);
      expect(mine[0].relations).toEqual(["DEVELOPMENT_MANAGER"]);
      expect(mine[0].myAssignments[0].isLeadershipBooking).toBe(true);
   });

});

it("does not grant the team roster to a released resource", async () => {
 seed();
 vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([row(9, 99, "Former member", 11, 5, "Lead", {status:"RELEASED", actualReleaseDate:day(-1)})] as never);
 expect(await getProjectViewForActor(actor(99),4)).toBeNull();
});
