import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
  hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
  isSuperAdmin: vi.fn((user: { isSuperAdmin?: boolean }) => user.isSuperAdmin === true),
}));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auditLog", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auditLog")>();
  return { ...original, writeOperationalAudit: vi.fn(original.writeOperationalAudit) };
});

import { createProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { getAccessibleProjectIds, getLedOrAssignedProjectIds, getUserProjectScopeOverride } from "@/lib/projectScope";
import { getResourceScope, getPerformanceScope } from "@/lib/authorization";
import { getProjectViewForActor } from "@/lib/projectAccess";

async function resetDatabase() {
  await prisma.$transaction(async (tx) => {
    const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
    for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
  });
}

interface World {
  dm: number; tl: number; pm: number; dev: number; mgmt: number;
  projectA: number; projectB: number;
  user: (id: number, caps: string[]) => UserWithRole;
}

async function seedWorld(): Promise<World> {
  await resetDatabase();
  const role = async (name: string) => (await prisma.role.create({ data: { name } })).id;
  const [rDm, rTl, rPm, rDev, rMgmt] = await Promise.all([role("Development Manager"), role("Team Lead"), role("Project Manager"), role("Developer"), role("Management")]);
  const mkUser = async (username: string, roleId: number) => (await prisma.user.create({ data: { username, fullName: username, passwordHash: "x", roleId } })).id;

  const dm = await mkUser("dm", rDm);
  const tl = await mkUser("tl", rTl);
  const pm = await mkUser("pm", rPm);
  const pmoDepartment = await prisma.department.create({ data: { name: "Project Management" } });
  await prisma.user.update({ where: { id: pm }, data: { departmentId: pmoDepartment.id } });
  const dev = await mkUser("dev", rDev);
  const mgmt = await mkUser("mgmt", rMgmt);

  const projectA = (await createProject({ projectCode: "A", name: "Project A", developmentManagerUserId: dm, projectManagerUserId: pm, initialTeamLeadUserIds: [tl], leadershipAllocationPercentages: { [dm]: 50 }, createdBy: dm })).id;
  const projectB = (await createProject({ projectCode: "B", name: "Project B", developmentManagerUserId: dm, leadershipAllocationPercentages: { [dm]: 50 }, createdBy: dm })).id;

  await createAssignment({ projectId: projectA, userId: dev, teamLeadUserId: tl, requireTeamLead: true, allocationPercentage: 100, assignedByUserId: dm });

  const user = (id: number, caps: string[]): UserWithRole => ({ id, caps } as unknown as UserWithRole);
  return { dm, tl, pm, dev, mgmt, projectA, projectB, user };
}

describe("project-scoped access", () => {
  let w: World;
  beforeEach(async () => { w = await seedWorld(); });

  it("getLedOrAssignedProjectIds: Team Lead gets their led project only, PM excluded by default", async () => {
    expect(await getLedOrAssignedProjectIds(w.tl)).toEqual([w.projectA]);
    expect(await getLedOrAssignedProjectIds(w.pm)).toEqual([]);
    expect(await getLedOrAssignedProjectIds(w.pm, { includePM: true })).toEqual([w.projectA]);
  });

  it("getLedOrAssignedProjectIds: Development Manager gets every project they manage", async () => {
    expect(await getLedOrAssignedProjectIds(w.dm)).toEqual(expect.arrayContaining([w.projectA, w.projectB]));
  });

  it("getAccessibleProjectIds: org-wide-default viewer with no override is unrestricted (null)", async () => {
    expect(await getAccessibleProjectIds(w.user(w.mgmt, []), { hasOrgWideDefault: true })).toBeNull();
  });

  it("getAccessibleProjectIds: org-wide-default viewer with an override is restricted to it", async () => {
    await prisma.userProjectScope.create({ data: { userId: w.mgmt, projectId: w.projectA } });
    expect(await getUserProjectScopeOverride(w.mgmt)).toEqual([w.projectA]);
    expect(await getAccessibleProjectIds(w.user(w.mgmt, []), { hasOrgWideDefault: true })).toEqual([w.projectA]);
  });

  it("getResourceScope: org-wide holder with an override sees only that project's people", async () => {
    await prisma.userProjectScope.create({ data: { userId: w.mgmt, projectId: w.projectA } });
    const scope = await getResourceScope(w.user(w.mgmt, ["canViewAllResources"]));
    expect(scope).toContain(w.dev);
    expect(scope).toContain(w.dm); // leadership capacity is now booked on the project too
  });

  it("getResourceScope: org-wide holder with no override still sees everyone (regression guard)", async () => {
    const scope = await getResourceScope(w.user(w.mgmt, ["canViewAllResources"]));
    expect(scope).toEqual(expect.arrayContaining([w.dm, w.tl, w.pm, w.dev, w.mgmt]));
  });

  it("getPerformanceScope: project leadership now grants KPI visibility for that project's people (item 6)", async () => {
    const scope = await getPerformanceScope(w.user(w.tl, ["canViewPerformanceDetail"]));
    expect(scope).toContain(w.dev);
  });

  it("getPerformanceScope: Project Manager leadership does NOT grant KPI visibility (item 4 tier distinction)", async () => {
    const scope = await getPerformanceScope(w.user(w.pm, ["canViewPerformanceDetail"]));
    expect(scope).toEqual([w.pm]);
  });

  it("getResourceScope: a plain Developer's scope is unchanged at [self] (must never widen)", async () => {
    const scope = await getResourceScope(w.user(w.dev, []));
    expect(scope).toEqual([w.dev]);
  });

  it("getProjectViewForActor: an org-wide viewer's override excluding this project loses all view of it (no other relationship)", async () => {
    await prisma.userProjectScope.create({ data: { userId: w.mgmt, projectId: w.projectB } });
    const excluded = await getProjectViewForActor(w.user(w.mgmt, ["canViewAllResources"]), w.projectA);
    expect(excluded).toBeNull();
    const included = await getProjectViewForActor(w.user(w.mgmt, ["canViewAllResources"]), w.projectB);
    expect(included?.scope.fullProject).toBe(true);
  });
});
