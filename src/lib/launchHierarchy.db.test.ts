import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { getProjectViewForActor } from "@/lib/projectAccess";
import { getAuthorizedEmployeeProfile } from "@/lib/employeeProfile";
import { getAllDescendants } from "@/lib/hierarchy";
import { canOpenDepartment } from "@/lib/departmentVisibility";
import { canAssignStaffRole } from "@/lib/staffRoleAccess";

const users: Record<string, UserWithRole> = {};
let delivery: number, other: number, projectId: number, unrelatedProjectId: number;
beforeAll(async () => {
  // dbTestSetup rejects application databases before any destructive fixture setup.
  await prisma.$transaction(async tx => {
    const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
    for (const {TABLE_NAME} of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
  }, {timeout:60000});
  delivery = (await prisma.department.create({data:{name:"Project Delivery",kind:"DEVELOPMENT"}})).id;
  other = (await prisma.department.create({data:{name:"Other Department",kind:"SHARED_FUNCTION"}})).id;
  users.root = await prisma.user.create({data:{username:"launch-root",fullName:"Root",passwordHash:"fixture",isSuperAdmin:true},include:{role:true,adminRole:true}});
  const definitions = [
    {key:"chief",name:"Chief Delivery Officer",reportsTo:"root",caps:{canViewAllResources:true,canViewAllDepartments:true}},
    {key:"head",name:"Head of Delivery",reportsTo:"chief",caps:{canViewResources:true,canViewDepartments:true}},
    {key:"manager",name:"Development Manager",reportsTo:"head",caps:{canViewResources:true,canAssignResources:true,canViewDepartments:true}},
    {key:"lead",name:"Tech Lead",reportsTo:"manager",caps:{canViewResources:true,canViewEmployeeProfiles:true}},
    {key:"senior",name:"Senior Software Engineer",reportsTo:"lead",caps:{}},
    {key:"junior",name:"Junior Software Engineer",reportsTo:"senior",caps:{}},
    {key:"pm",name:"Project Manager",reportsTo:"head",caps:{canViewResources:true}},
    {key:"outsider",name:"Engineer",reportsTo:"root",caps:{}},
  ];
  for (const definition of definitions) {
    const role = await prisma.role.create({data:{name:definition.name,...definition.caps}});
    users[definition.key] = await prisma.user.create({data:{username:`launch-${definition.key}`,fullName:definition.name,passwordHash:"fixture",roleId:role.id,departmentId:definition.key === "outsider" ? other : delivery,reportsToId:users[definition.reportsTo].id},include:{role:true,adminRole:true}});
  }
  const project = await prisma.project.create({data:{projectCode:"LAUNCH",name:"Launch Project",status:"ACTIVE",developmentManagerUserId:users.manager.id,projectManagerUserId:users.pm.id,deliveryManagerUserId:users.head.id,createdBy:users.root.id}});
  projectId = project.id;
  const team = await prisma.projectTeam.create({data:{projectId,name:"Delivery Team",teamLeadUserId:users.lead.id}});
  for (const key of ["senior","junior"]) await prisma.projectResourceAssignment.create({data:{projectId,userId:users[key].id,projectTeamId:team.id,teamLeadUserId:users.lead.id,allocationPercentage:100,startDate:new Date(Date.now()-86400000),status:"ACTIVE",assignedByUserId:users.root.id}});
  unrelatedProjectId = (await prisma.project.create({data:{projectCode:"OTHER",name:"Unrelated Project",status:"ACTIVE",developmentManagerUserId:users.outsider.id,createdBy:users.root.id}})).id;
});
describe("launch: persisted employee roles across the delivery hierarchy", () => {
  it.each(["senior","junior"])("%s can see their project roster without gaining peer assignment or employee profile access", async key => {
    const view = await getProjectViewForActor(users[key],projectId);
    expect(view?.people.map(person=>person.userId)).toEqual(expect.arrayContaining([users.manager.id,users.lead.id,users.pm.id,users.head.id,users.senior.id,users.junior.id]));
    expect(view?.assignments.every(row=>row.userId===users[key].id)).toBe(true);
    expect(await getAuthorizedEmployeeProfile(users[key],users.lead.id)).toBeNull();
    expect(await getProjectViewForActor(users[key],unrelatedProjectId)).toBeNull();
    expect(await getResourceScope(users[key])).toEqual([users[key].id]);
  });
  it.each(["lead","manager","pm","head"])("%s sees project members within their configured resource scope", async key => {
    expect(await getResourceScope(users[key])).toEqual(expect.arrayContaining([users.senior.id,users.junior.id]));
    expect(await getResourceScope(users[key])).not.toContain(users.outsider.id);
    expect((await getProjectViewForActor(users[key],projectId))?.scope.fullProject).toBe(true);
    expect(hasCapability(users[key],"canAssignResources")).toBe(key==="manager");
  });
  it("department visibility and resource visibility remain separate from reporting rank", async () => {
    expect(canOpenDepartment(users.head,delivery)).toBe(true);
    expect(canOpenDepartment(users.head,other)).toBe(false);
    expect(canOpenDepartment(users.junior,delivery)).toBe(false);
    expect(canOpenDepartment(users.chief,other)).toBe(true);
    expect(await getResourceScope(users.chief)).toContain(users.outsider.id);
    const descendants = await getAllDescendants(users.head.id);
    expect(descendants.map(person=>person.id)).toEqual(expect.arrayContaining([users.manager.id,users.lead.id,users.senior.id,users.junior.id]));
  });
  it("scoped profile readers cannot view unrelated employees or assign elevated roles", async () => {
    expect((await getAuthorizedEmployeeProfile(users.lead,users.junior.id))?.id).toBe(users.junior.id);
    expect(await getAuthorizedEmployeeProfile(users.lead,users.outsider.id)).toBeNull();
    expect(canAssignStaffRole(users.manager,{canManageUsers:true})).toBe(false);
    expect(canAssignStaffRole(users.root,{canManageUsers:true})).toBe(true);
    expect(hasCapability(users.root,"canManageStaffRoles")).toBe(true);
    expect(canOpenDepartment(users.root,other)).toBe(true);
  });
});
