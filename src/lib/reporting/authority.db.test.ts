import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { resolveReportingAuthority, resolveProjectReportingContext, isReportingAuthorityError } from "@/lib/reporting/authority";

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

interface World {
   devDept: number; pmoDept: number; sharedDept: number; sharedDeptNoHod: number;
   devHod: number; pmoHod: number; sharedHod: number;
   dm: number; tl: number; se: number;
   pm: number; hop: number; pc: number;
   sharedResource: number; sharedResourceNoHod: number;
   artea: number;
}

/** Development dept (HOD) <- DM <- TL <- SE, one project (Artea). PMO dept (HOD) <- PM/HOP/PC on
 * the same project. A Shared dept with an HOD and one without, each with a home-department member. */
async function seedWorld(): Promise<World> {
   await resetDatabase();
   const role = async (name: string) => (await prisma.role.create({ data: { name } })).id;
   const [rHod, rDm, rTl, rDev, rPm, rHop, rPc] = await Promise.all([
      role("Dept HOD"), role("Development Manager"), role("Team Lead"), role("Software Engineer"), role("Project Manager"), role("Head of Program"), role("Project Coordinator"),
   ]);

   const devDept = (await prisma.department.create({ data: { name: "Development", kind: "DEVELOPMENT" } })).id;
   const pmoDept = (await prisma.department.create({ data: { name: "PMO", kind: "PMO" } })).id;
   const sharedDept = (await prisma.department.create({ data: { name: "BA", kind: "SHARED_FUNCTION" } })).id;
   const sharedDeptNoHod = (await prisma.department.create({ data: { name: "SQA", kind: "SHARED_FUNCTION" } })).id;

   const user = async (username: string, roleId: number, departmentId: number | null = null) =>
      (await prisma.user.create({ data: { username, fullName: username.toUpperCase(), passwordHash: "x", roleId, departmentId } })).id;

   const devHod = await user("devhod", rHod, devDept);
   const pmoHod = await user("pmohod", rHod, pmoDept);
   const sharedHod = await user("bahod", rHod, sharedDept);
   const dm = await user("dm", rDm, devDept);
   const tl = await user("tl", rTl, devDept);
   const se = await user("se", rDev, devDept);
   const pm = await user("pm", rPm, pmoDept);
   const hop = await user("hop", rHop, pmoDept);
   const pc = await user("pc", rPc, pmoDept);
   const sharedResource = await user("baresource", rDev, sharedDept);
   const sharedResourceNoHod = await user("sqaresource", rDev, sharedDeptNoHod);

   await Promise.all([
      prisma.department.update({ where: { id: devDept }, data: { hodId: devHod } }),
      prisma.department.update({ where: { id: pmoDept }, data: { hodId: pmoHod } }),
      prisma.department.update({ where: { id: sharedDept }, data: { hodId: sharedHod } }),
   ]);

   const artea = (await createProject({ projectCode: "ARTEA", name: "Artea", developmentManagerUserId: dm, initialTeamLeadUserIds: [tl], createdBy: devHod })).id;
   await prisma.project.update({ where: { id: artea }, data: { projectManagerUserId: pm, hopUserId: hop } });
   await createAssignment({ userId: se, projectId: artea, teamLeadUserId: tl, allocationPercentage: 100, startDate: new Date("2020-01-01"), assignedByUserId: devHod });
   await createAssignment({ userId: pc, projectId: artea, allocationPercentage: 100, startDate: new Date("2020-01-01"), assignedByUserId: pmoHod });

   return { devDept, pmoDept, sharedDept, sharedDeptNoHod, devHod, pmoHod, sharedHod, dm, tl, se, pm, hop, pc, sharedResource, sharedResourceNoHod, artea };
}

describe("resolveReportingAuthority (real Prisma, DB-backed)", () => {
   let world: World;
   beforeEach(async () => { world = await seedWorld(); });

   it("Development: SE resolves to their project's Team Lead", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.se, projectId: world.artea });
      expect(isReportingAuthorityError(outcome)).toBe(false);
      expect(outcome).toMatchObject({ authorityUserId: world.tl, authorityLevel: "TEAM_LEAD", authorityType: "PROJECT", fallbackDepth: 0 });
   });

   it("Development: the Team Lead's own resolution is the Development Manager", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.tl, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.dm, authorityLevel: "DEVELOPMENT_MANAGER", fallbackDepth: 0 });
   });

   it("Development: the Development Manager's own resolution is the Department HOD", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.dm, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.devHod, authorityLevel: "DEPARTMENT_HOD", authorityType: "FUNCTIONAL", departmentId: world.devDept });
   });

   it("Development: no projectId resolves straight to the Department HOD (project participation never substitutes for functional reporting)", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.se });
      expect(outcome).toMatchObject({ authorityUserId: world.devHod, authorityLevel: "DEPARTMENT_HOD" });
   });

   it("PMO: PC resolves to the Project Manager", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.pc, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.pm, authorityLevel: "PROJECT_MANAGER", fallbackDepth: 0 });
   });

   it("PMO: the PM's own resolution is the HOP", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.pm, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.hop, authorityLevel: "HOP", fallbackDepth: 0 });
   });

   it("PMO: the HOP's own resolution is the PMO Department HOD", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.hop, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.pmoHod, authorityLevel: "DEPARTMENT_HOD", departmentId: world.pmoDept });
   });

   it("PMO: PC falls back to HOP when the project has no Project Manager", async () => {
      await prisma.project.update({ where: { id: world.artea }, data: { projectManagerUserId: null } });
      const outcome = await resolveReportingAuthority({ userId: world.pc, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.hop, authorityLevel: "HOP", fallbackDepth: 1 });
   });

   it("Shared function: a BA resource resolves straight to the BA HOD regardless of project", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.sharedResource, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.sharedHod, authorityLevel: "DEPARTMENT_HOD", departmentId: world.sharedDept });
   });

   it("Shared function: a department with no HOD fails as NO_FUNCTIONAL_AUTHORITY, never borrowing another department's HOD (e.g. Development's)", async () => {
      const outcome = await resolveReportingAuthority({ userId: world.sharedResourceNoHod, projectId: world.artea });
      expect(outcome).toEqual({ error: "NO_FUNCTIONAL_AUTHORITY" });
   });

   it("one user can head two departments -- each resolves independently to that same person", async () => {
      await prisma.department.update({ where: { id: world.sharedDeptNoHod }, data: { hodId: world.devHod } });
      const sqa = await resolveReportingAuthority({ userId: world.sharedResourceNoHod, projectId: world.artea });
      const dev = await resolveReportingAuthority({ userId: world.se });
      expect(sqa).toMatchObject({ authorityUserId: world.devHod, departmentId: world.sharedDeptNoHod });
      expect(dev).toMatchObject({ authorityUserId: world.devHod, departmentId: world.devDept });
   });

   it("an inactive Team Lead is skipped in favor of the Development Manager", async () => {
      await prisma.user.update({ where: { id: world.tl }, data: { isActive: false } });
      const outcome = await resolveReportingAuthority({ userId: world.se, projectId: world.artea });
      expect(outcome).toMatchObject({ authorityUserId: world.dm, authorityLevel: "DEVELOPMENT_MANAGER", fallbackDepth: 1 });
   });

   it("resolveProjectReportingContext reports the full hierarchy and fallbackUsed/fallbackDepth", async () => {
      await prisma.user.update({ where: { id: world.tl }, data: { isActive: false } });
      const context = await resolveProjectReportingContext(world.se, world.artea);
      expect(context.fallbackUsed).toBe(true);
      expect(context.fallbackDepth).toBe(1);
      expect(context.hierarchy).toEqual([
         { level: "TEAM_LEAD", userId: world.tl },
         { level: "DEVELOPMENT_MANAGER", userId: world.dm },
         { level: "DEPARTMENT_HOD", userId: world.devHod },
      ]);
      expect(context.department).toMatchObject({ id: world.devDept, hodId: world.devHod });
   });

   it("does not mutate F1/F2 historical data: seeding and resolving never touches ProjectDevelopmentManagerPeriod or WeeklyScore rows", async () => {
      const periodsBefore = await prisma.projectDevelopmentManagerPeriod.count();
      const scoresBefore = await prisma.weeklyScore.count();
      await resolveReportingAuthority({ userId: world.se, projectId: world.artea });
      await resolveProjectReportingContext(world.dm, world.artea);
      expect(await prisma.projectDevelopmentManagerPeriod.count()).toBe(periodsBefore);
      expect(await prisma.weeklyScore.count()).toBe(scoresBefore);
   });
});
