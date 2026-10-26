/**
 * F1 verification fixture. Seeds a DISPOSABLE database with the personas and
 * projects needed for browser validation of the Project & Resource operating model.
 * Refuses to run unless DATABASE_URL points at a database named xone_f1_*.
 *   DATABASE_URL=mysql://.../xone_f1_verify npx tsx scripts/demo/f1-seed-verification.ts
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";

const url = process.env.DATABASE_URL ?? "";
if (!/\/xone_f1_[A-Za-z0-9_]+(\?|$)/.test(url)) throw new Error("Refusing to seed: DATABASE_URL must target a disposable xone_f1_* database.");

const PASSWORD = process.env.XONE_FIXTURE_PASSWORD ?? "";
if (PASSWORD.length < 12) throw new Error("Set XONE_FIXTURE_PASSWORD (12+ characters) for the fixture accounts; fixture passwords are never committed.");
const day = (offset: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };

async function main() {
   const hash = await bcrypt.hash(PASSWORD, 8);
   const roles = Object.fromEntries(await Promise.all(
      [["Developer", false], ["Team Lead", false], ["Development Manager", false], ["Management", true], ["Resource Admin", false]].map(async ([name, top]) =>
         [name as string, await prisma.role.create({ data: { name: name as string, isTopOfHierarchy: top as boolean } })] as const),
   ));
   const adminRole = (name: string, caps: Record<string, boolean>) => prisma.adminRole.create({ data: { name, ...caps } });
   const resourceAdmin = await adminRole("F1 Resource Admin", {
      canViewProjects: true, canCreateProjects: true, canEditProjects: true, canManageProjectTeams: true,
      canViewResources: true, canViewAllResources: true, canAssignResources: true, canEditAssignment: true,
      canScheduleRelease: true, canViewBench: true, canViewAuditLog: true,
   });
   const management = await adminRole("F1 Management (read only)", {
      canViewProjects: true, canViewResources: true, canViewAllResources: true, canViewBench: true, canViewForecast: true, canViewCapacity: true,
   });
   const teamLeadCaps = await adminRole("F1 Team Lead", { canViewResources: true, canCreateRequest: true });

   const mk = (username: string, fullName: string, role: string, adminRoleId: number | null, reportsToId: number | null = null) =>
      prisma.user.create({ data: { username, fullName, passwordHash: hash, roleId: roles[role].id, adminRoleId, reportsToId, email: `${username}@example.test` } });
   const mgmt = await mk("f1.mgmt", "Morgan Management", "Management", management.id);
   const admin = await mk("f1.admin", "Alex Admin", "Resource Admin", resourceAdmin.id, mgmt.id);
   const dm = await mk("f1.dm", "Ali DevManager", "Development Manager", null, mgmt.id);
   const dm2 = await mk("f1.dm2", "Dana DevManager", "Development Manager", null, mgmt.id);
   const tla = await mk("f1.tla", "Saim TeamLead", "Team Lead", teamLeadCaps.id, dm.id);
   const tlb = await mk("f1.tlb", "Rizwan TeamLead", "Team Lead", teamLeadCaps.id, dm.id);
   const tlc = await mk("f1.tlc", "Farhan TeamLead", "Team Lead", teamLeadCaps.id, dm2.id);
   const sami = await mk("f1.sami", "Muhammad Sami", "Developer", null, tla.id);
   const rafay = await mk("f1.rafay", "Abdul Rafay", "Developer", null, tlb.id);
   const dev3 = await mk("f1.dev3", "Dev Three", "Developer", null, tla.id);
   await mk("f1.dev4", "Dev Four", "Developer", null, tlc.id);
   void admin;

   const artea = await prisma.project.create({ data: { projectCode: "ARTEA", name: "Artea", clientName: "Artea Bank", status: "ACTIVE", developmentManagerUserId: dm.id } });
   const cb = await prisma.project.create({ data: { projectCode: "CBBANK", name: "CB Bank", clientName: "CB", status: "ACTIVE", developmentManagerUserId: dm2.id } });
   await prisma.project.create({ data: { projectCode: "LEGACY", name: "Legacy Shell", status: "ACTIVE" } });
   for (const [project, user] of [[artea, dm], [cb, dm2]] as const) {
      await prisma.projectDevelopmentManagerPeriod.create({ data: { projectId: project.id, userId: user.id, effectiveFrom: day(-90) } });
   }
   const teamA = await prisma.projectTeam.create({ data: { projectId: artea.id, name: "Team Saim", teamLeadUserId: tla.id } });
   const teamB = await prisma.projectTeam.create({ data: { projectId: artea.id, name: "Team Rizwan", teamLeadUserId: tlb.id } });
   const teamC = await prisma.projectTeam.create({ data: { projectId: cb.id, name: "Team Farhan", teamLeadUserId: tlc.id } });

   const assign = (projectId: number, teamId: number, leadId: number, userId: number, pct: number, role: string) =>
      prisma.projectResourceAssignment.create({ data: { projectId, projectTeamId: teamId, teamLeadUserId: leadId, userId, allocationPercentage: pct, projectRole: role, startDate: day(-30), status: "ACTIVE", assignedByUserId: admin.id } });
   await assign(artea.id, teamA.id, tla.id, sami.id, 100, "Backend Developer");
   await assign(artea.id, teamB.id, tlb.id, rafay.id, 100, "Front End Developer");
   await assign(artea.id, teamA.id, tla.id, dev3.id, 50, "QA");
   await assign(cb.id, teamC.id, tlc.id, dev3.id, 50, "QA");
   console.log(JSON.stringify({ projects: { artea: artea.id, cb: cb.id }, users: { sami: sami.id, rafay: rafay.id, dev3: dev3.id, tla: tla.id, tlb: tlb.id, tlc: tlc.id, dm: dm.id, dm2: dm2.id } }));
}

main().finally(() => prisma.$disconnect());
