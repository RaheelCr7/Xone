/**
 * F3 browser-validation fixture. Seeds a DISPOSABLE database (name must match xone_f3_*).
 *   DATABASE_URL=mysql://.../xone_f3_browser npx tsx scripts/demo/f3-seed-browser.ts
 * Personas (password from XONE_FIXTURE_PASSWORD): f3.emp, f3.emp2, f3.emp3, f3.bench, f3.out (employees), f3.mgr (their direct manager),
 * f3.tl (Team Lead), f3.dm (Development Manager), f3.rm (Resource Manager), f3.mgmt (Management), f3.hod (Head of Delivery), f3.admin (leave-type admin)
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";

const url = process.env.DATABASE_URL ?? "";
if (!/\/xone_f3_[A-Za-z0-9_]+(\?|$)/.test(url)) throw new Error("Refusing to seed: DATABASE_URL must target a disposable xone_f3_* database.");

const PASSWORD = process.env.XONE_FIXTURE_PASSWORD ?? "";
if (PASSWORD.length < 12) throw new Error("Set XONE_FIXTURE_PASSWORD (12+ characters) for the fixture accounts; fixture passwords are never committed.");
const day = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const cal = (n: number) => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

async function main() {
   const hash = await bcrypt.hash(PASSWORD, 8);
   const role = (name: string, top = false) => prisma.role.create({ data: { name, isTopOfHierarchy: top } });
   const [rHod, rDm, rMgr, rTl, rDev, rMgmt, rRm, rAdmin] = await Promise.all([role("Head of Delivery", true), role("Development Manager"), role("Delivery Manager"), role("Team Lead"), role("Developer"), role("Management"), role("Resource Manager"), role("HR Admin")]);
   const adminRole = (name: string, caps: Record<string, boolean>) => prisma.adminRole.create({ data: { name, ...caps } });
   const mgmtCaps = await adminRole("F3 Management", { canViewAllLeave: true, canViewPerformanceSummary: true, canViewAuditLog: true, canManagePerformance: true });
   const rmCaps = await adminRole("F3 Resource Manager", { canViewResources: true, canViewAllResources: true, canViewBench: true, canViewForecast: true, canViewProjects: true, canAssignResources: true, canViewCapacity: true });
   const leaveAdmin = await adminRole("F3 Leave Admin", { canManageLeaveTypes: true, canViewAuditLog: true });
   const viewer = await adminRole("F3 Viewer", { canViewResources: true });

   const mk = (username: string, fullName: string, roleId: number, adminRoleId: number | null, reportsToId: number | null = null) =>
      prisma.user.create({ data: { username, fullName, passwordHash: hash, roleId, adminRoleId, reportsToId, email: `${username}@example.test` } });
   const hod = await mk("f3.hod", "Hana HeadOfDelivery", rHod.id, null);
   const dm = await mk("f3.dm", "Dev DevManager", rDm.id, null, hod.id);
   const mgr = await mk("f3.mgr", "Maya Manager", rMgr.id, null, hod.id);
   const tl = await mk("f3.tl", "Tariq TeamLead", rTl.id, viewer.id, dm.id);
   await mk("f3.rm", "Rita ResourceManager", rRm.id, rmCaps.id, hod.id);
   await mk("f3.mgmt", "Morgan Management", rMgmt.id, mgmtCaps.id, hod.id);
   await mk("f3.admin", "Alex LeaveAdmin", rAdmin.id, leaveAdmin.id, hod.id);
   const emp = await mk("f3.emp", "Emma Employee", rDev.id, null, mgr.id);
   const emp2 = await mk("f3.emp2", "Sara SharedDev", rDev.id, null, mgr.id);
   const emp3 = await mk("f3.emp3", "Omar Pending", rDev.id, null, mgr.id);
   const bench = await mk("f3.bench", "Ben Bench", rDev.id, null, mgr.id);
   await mk("f3.out", "Olivia Outsider", rDev.id, null, hod.id);

   const project = async (code: string, name: string) => {
      const p = await prisma.project.create({ data: { projectCode: code, name, status: "ACTIVE", developmentManagerUserId: dm.id } });
      await prisma.projectDevelopmentManagerPeriod.create({ data: { projectId: p.id, userId: dm.id, effectiveFrom: day(-120) } });
      const team = await prisma.projectTeam.create({ data: { projectId: p.id, name: `Team ${code}`, teamLeadUserId: tl.id } });
      return { id: p.id, teamId: team.id };
   };
   const artea = await project("ARTEA", "Artea");
   const cfg = await project("CFG", "CFG");
   const assign = (p: { id: number; teamId: number }, userId: number, pct: number) => prisma.projectResourceAssignment.create({
      data: { projectId: p.id, projectTeamId: p.teamId, teamLeadUserId: tl.id, userId, allocationPercentage: pct, projectRole: "Developer", startDate: day(-60), status: "ACTIVE", assignedByUserId: hod.id },
   });
   await assign(artea, emp.id, 100);
   await assign(artea, emp2.id, 50);
   await assign(cfg, emp2.id, 50);
   await assign(artea, emp3.id, 100);

   // The migration seeds ANNUAL / SICK / CASUAL / UNPAID / OTHER.
   const type = (code: string) => prisma.leaveType.findUniqueOrThrow({ where: { code } });
   const [annual, sick, casual] = await Promise.all([type("ANNUAL"), type("SICK"), type("CASUAL")]);

   const leave = (userId: number, approverId: number, typeId: number, s: number, e: number, status: "PENDING" | "APPROVED", reason: string, portion: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF" = "FULL_DAY") =>
      prisma.leaveRequest.create({ data: { userId, leaveTypeId: typeId, startDate: cal(s), endDate: cal(e), startPortion: portion, endPortion: portion, status, reason, approverId, approverSource: "DIRECT_MANAGER", decidedAt: status === "APPROVED" ? new Date() : null, decidedById: status === "APPROVED" ? approverId : null } });
   await leave(emp2.id, mgr.id, sick.id, 0, 1, "APPROVED", "SECRET-MEDICAL-REASON");   // shared + on leave today
   await leave(emp2.id, mgr.id, annual.id, 8, 9, "APPROVED", "SECRET-TRIP");           // upcoming
   await leave(bench.id, mgr.id, casual.id, 0, 0, "APPROVED", "SECRET-ERRAND");        // bench + on leave today
   await leave(emp.id, mgr.id, casual.id, 0, 0, "APPROVED", "SECRET-HALFDAY", "SECOND_HALF"); // partial today
   await leave(emp3.id, mgr.id, annual.id, 2, 3, "PENDING", "SECRET-WEDDING");         // pending, starts soon
   console.log(JSON.stringify({ ids: { emp: emp.id, emp2: emp2.id, emp3: emp3.id, bench: bench.id, mgr: mgr.id, tl: tl.id, dm: dm.id, artea: artea.id, cfg: cfg.id } }));
}

main().finally(() => prisma.$disconnect());
