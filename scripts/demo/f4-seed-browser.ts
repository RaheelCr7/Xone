/**
 * F4 browser-validation fixture, layered on the migrated + operationalized disposable database (xone_f4_*).
 *   DATABASE_URL=mysql://.../xone_f4_verify npx tsx --conditions react-server scripts/demo/f4-seed-browser.ts
 * Persona password: taken from XONE_FIXTURE_PASSWORD (never committed)
 *   f4.emp / f4.emp2 (shared) / f4.emp3 / f4.bench / f4.mover / f4.out  employees      f4.mgr  direct manager
 *   f4.tl  Team Lead    f4.dm  Development Manager    f4.rm  Resource Manager    f4.perf  Performance Manager
 *   f4.mgmt  Management    raheel  Super Admin    raheel.rehman  Head of Delivery
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";
import { updateProject } from "../../src/lib/resourceProjects";
import { createTeam } from "../../src/lib/resourceTeams";
import { createAssignment } from "../../src/lib/resourceAssignments";
import { moveResource } from "../../src/lib/resourceTransfers";

const url = process.env.DATABASE_URL ?? "";
if (!/\/xone_(f4|rc_promotion)_[A-Za-z0-9_]+(\?|$)/.test(url)) throw new Error("Refusing to seed: DATABASE_URL must target a disposable xone_f4_* database.");

const PASSWORD = process.env.XONE_FIXTURE_PASSWORD ?? "";
if (PASSWORD.length < 12) throw new Error("Set XONE_FIXTURE_PASSWORD (12+ characters) for the fixture accounts; fixture passwords are never committed.");
const day = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const cal = (n: number) => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

async function main() {
   const hash = await bcrypt.hash(PASSWORD, 8);
   const hod = await prisma.user.findUniqueOrThrow({ where: { username: "raheel.rehman" } });
   const admin = await prisma.user.findUniqueOrThrow({ where: { username: "raheel" } });
   await prisma.user.updateMany({ where: { username: { in: ["raheel.rehman", "raheel"] } }, data: { passwordHash: hash, isSuspended: false, isActive: true } });

   // Fixture: an active KPI template for every scored staff role that lacks one (real templates come from the Performance admin).
   const roles = await prisma.role.findMany({ where: { isTopOfHierarchy: false, users: { some: { isActive: true } } }, select: { id: true } });
   for (const role of roles) {
      if (await prisma.kpiTemplate.findFirst({ where: { roleId: role.id, status: "ACTIVE" } })) continue;
      await prisma.kpiTemplate.create({ data: { roleId: role.id, version: 1, status: "ACTIVE", effectiveFrom: day(-400), items: { create: [{ text: "Delivery", weight: 60, order: 1 }, { text: "Quality", weight: 40, order: 2 }] } } });
   }

   const role = (name: string) => prisma.role.create({ data: { name, isTopOfHierarchy: false } });
   const [rDev, rTl, rMgr, rDm, rMgmt, rRm, rPerf] = await Promise.all([role("F4 Developer"), role("F4 Team Lead"), role("F4 Delivery Manager"), role("F4 Development Manager"), role("F4 Management"), role("F4 Resource Manager"), role("F4 Performance Manager")]);
   for (const r of [rDev, rTl]) await prisma.kpiTemplate.create({ data: { roleId: r.id, version: 1, status: "ACTIVE", effectiveFrom: day(-400), items: { create: [{ text: "Delivery", weight: 60, order: 1 }, { text: "Quality", weight: 40, order: 2 }] } } });
   const adminRole = (name: string, caps: Record<string, boolean>) => prisma.adminRole.create({ data: { name, ...caps } });
   const ai = { canUseAI: true, canUseAIResourceQuery: true, canUseAIPerformanceQuery: true, canUseAIProjectQuery: true, canUseAIForecastQuery: true };
   const aEmployee = await adminRole("F4 Employee", { canUseAI: true });
   const aTl = await adminRole("F4 Team Lead", { canViewResources: true, canCreateRequest: true, canViewPerformanceDetail: true, ...ai });
   const aDm = await adminRole("F4 Development Manager", { canViewProjects: true, canViewResources: true, canViewPerformanceDetail: true, ...ai });
   const aRm = await adminRole("F4 Resource Manager", { canViewProjects: true, canViewResources: true, canViewAllResources: true, canViewBench: true, canViewForecast: true, canViewCapacity: true, canAssignResources: true, canEditAssignment: true, canScheduleRelease: true, canViewAllRequests: true, canManageRequests: true, canProposeCandidates: true, canManageSkills: true, ...ai });
   const aPerf = await adminRole("F4 Performance Manager", { canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewPerformanceHistory: true, canManagePerformance: true, canManageStaffRoles: true, canUseAI: true, canUseAIPerformanceQuery: true });
   const aMgmt = await adminRole("F4 Management", { canManagePerformance: true, canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewPerformanceHistory: true, canViewForecast: true, canViewCapacity: true, canViewAllLeave: true, canViewAuditLog: true, canViewAllResources: true, canViewResources: true, canViewBench: true, canViewProjects: true, ...ai });

   const mk = (username: string, fullName: string, roleId: number, adminRoleId: number | null, reportsToId: number | null) =>
      prisma.user.create({ data: { username, fullName, passwordHash: hash, roleId, adminRoleId, reportsToId, email: `${username}@example.test` } });
   const dm = await mk("f4.dm", "Dev DevManager", rDm.id, aDm.id, hod.id);
   const mgr = await mk("f4.mgr", "Maya Manager", rMgr.id, null, hod.id);
   const tl = await mk("f4.tl", "Tariq TeamLead", rTl.id, aTl.id, dm.id);
   await mk("f4.rm", "Rita ResourceManager", rRm.id, aRm.id, hod.id);
   await mk("f4.perf", "Peter PerformanceManager", rPerf.id, aPerf.id, hod.id);
   await mk("f4.mgmt", "Morgan Management", rMgmt.id, aMgmt.id, hod.id);
   const dev = (u: string, n: string) => mk(u, n, rDev.id, aEmployee.id, mgr.id);
   const emp = await dev("f4.emp", "Emma Employee"), emp2 = await dev("f4.emp2", "Sara SharedDev"), emp3 = await dev("f4.emp3", "Omar Pending");
   const bench = await dev("f4.bench", "Ben Bench"), mover = await dev("f4.mover", "Mia Mover"), out = await dev("f4.out", "Olivia Outsider");

   // Leadership: f4.dm manages ARTEA and CFG; f4.tl leads a team on ARTEA. Everyone below is assigned through the validated command.
   const project = async (code: string) => prisma.project.findUniqueOrThrow({ where: { projectCode: code } });
   const artea = await project("ARTEA"), cfg = await project("CFG"), cb = await project("CB_BANK"), support = await project("SUPPORT");
   for (const p of [artea, cfg]) await updateProject(p.id, { developmentManagerUserId: dm.id }, admin.id);
   await createTeam({ projectId: artea.id, name: "Team Tariq", teamLeadUserId: tl.id, actorId: admin.id });
   const lead = async (code: string) => (await prisma.projectTeam.findFirstOrThrow({ where: { projectId: (await project(code)).id, active: true, teamLeadUserId: { not: null } }, orderBy: { id: "asc" } })).teamLeadUserId!;
   const cfgLead = await lead("CFG"), cbLead = await lead("CB_BANK"), supportLead = await lead("SUPPORT");
   const assign = (projectId: number, userId: number, teamLeadUserId: number, pct: number, start = -30) => createAssignment({ projectId, userId, teamLeadUserId, requireTeamLead: true, allocationPercentage: pct, startDate: day(start), plannedReleaseDate: null, assignedByUserId: admin.id });
   await assign(artea.id, emp.id, tl.id, 100);
   await assign(artea.id, emp2.id, tl.id, 50); await assign(cfg.id, emp2.id, cfgLead, 50);
   await assign(artea.id, emp3.id, tl.id, 100);
   const moverSource = await assign(artea.id, mover.id, tl.id, 100);
   await moveResource({ assignmentId: moverSource.assignment!.id, targetProjectId: cb.id, targetTeamLeadUserId: cbLead, effectiveDate: day(10), actorId: admin.id });
   await assign(support.id, out.id, supportLead, 100);

   // Current review period + one open resource request.
   await prisma.reviewPeriod.create({ data: { type: "WEEKLY", label: "F4-P0", startDate: day(-3), endDate: day(4), status: "SCORING" } });
   await prisma.reviewPeriod.create({ data: { type: "WEEKLY", label: "F4-P1", startDate: day(4), endDate: day(11), status: "UPCOMING" } });
   await prisma.resourceRequest.create({ data: { projectId: artea.id, requestedByUserId: tl.id, numberOfResources: 1, allocationPercentage: 100, requiredFromDate: day(14), requiredUntilDate: day(90), priority: "HIGH", reason: "Backfill", status: "REQUESTED", requiredStaffRoleId: rDev.id } });

   const annual = await prisma.leaveType.findUniqueOrThrow({ where: { code: "ANNUAL" } });
   const sick = await prisma.leaveType.findUniqueOrThrow({ where: { code: "SICK" } });
   const leave = (userId: number, typeId: number, s: number, e: number, status: "PENDING" | "APPROVED", reason: string, portion: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF" = "FULL_DAY") =>
      prisma.leaveRequest.create({ data: { userId, leaveTypeId: typeId, startDate: cal(s), endDate: cal(e), startPortion: portion, endPortion: portion, status, reason, approverId: mgr.id, approverSource: "DIRECT_MANAGER", decidedAt: status === "APPROVED" ? new Date() : null, decidedById: status === "APPROVED" ? mgr.id : null } });
   await leave(emp2.id, sick.id, 0, 1, "APPROVED", "SECRET-MEDICAL");
   await leave(bench.id, annual.id, 0, 0, "APPROVED", "SECRET-ERRAND");
   await leave(emp.id, annual.id, 0, 0, "APPROVED", "SECRET-HALF", "SECOND_HALF");
   await leave(emp3.id, annual.id, 2, 3, "PENDING", "SECRET-WEDDING");
   // Persona roles are scored roles too: give every role that still lacks an active template one (fixture only).
   for (const r of await prisma.role.findMany({ where: { isTopOfHierarchy: false, users: { some: { isActive: true } } }, select: { id: true } })) {
      if (await prisma.kpiTemplate.findFirst({ where: { roleId: r.id, status: "ACTIVE" } })) continue;
      await prisma.kpiTemplate.create({ data: { roleId: r.id, version: 1, status: "ACTIVE", effectiveFrom: day(-400), items: { create: [{ text: "Delivery", weight: 60, order: 1 }, { text: "Quality", weight: 40, order: 2 }] } } });
   }
   console.log(JSON.stringify({ ids: { emp: emp.id, emp2: emp2.id, emp3: emp3.id, bench: bench.id, mover: mover.id, out: out.id, tl: tl.id, dm: dm.id, mgr: mgr.id, artea: artea.id, cfg: cfg.id, cb: cb.id } }));
}

main().finally(() => prisma.$disconnect());
