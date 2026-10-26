/**
 * F2 browser-validation fixture. Seeds a DISPOSABLE database (name must match xone_f2_*).
 *   DATABASE_URL=mysql://.../xone_f2_browser npx tsx scripts/demo/f2-seed-browser.ts
 * Personas (password from XONE_FIXTURE_PASSWORD): f2.admin, f2.hod, f2.dm, f2.mgmt, f2.tla/tlb/tlc, f2.sami, f2.shared, f2.rafay, f2.bench
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";

const url = process.env.DATABASE_URL ?? "";
if (!/\/xone_f2_[A-Za-z0-9_]+(\?|$)/.test(url)) throw new Error("Refusing to seed: DATABASE_URL must target a disposable xone_f2_* database.");

const PASSWORD = process.env.XONE_FIXTURE_PASSWORD ?? "";
if (PASSWORD.length < 12) throw new Error("Set XONE_FIXTURE_PASSWORD (12+ characters) for the fixture accounts; fixture passwords are never committed.");
const day = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

async function main() {
   const hash = await bcrypt.hash(PASSWORD, 8);
   const role = (name: string, top = false) => prisma.role.create({ data: { name, isTopOfHierarchy: top } });
   const [rHod, rDm, rTl, rDev, rMgmt, rAdmin] = await Promise.all([role("Head of Delivery", true), role("Development Manager"), role("Team Lead"), role("Developer"), role("Management"), role("Resource Admin")]);
   const adminRole = (name: string, caps: Record<string, boolean>) => prisma.adminRole.create({ data: { name, ...caps } });
   const scorer = await adminRole("F2 Scorer", { canViewPerformanceDetail: true, canViewPerformanceSummary: true });
   const mgmtCaps = await adminRole("F2 Management", { canManagePerformance: true, canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewAuditLog: true });
   const resAdmin = await adminRole("F2 Resource Admin", {
      canViewProjects: true, canEditProjects: true, canManageProjectTeams: true, canViewResources: true, canViewAllResources: true,
      canAssignResources: true, canEditAssignment: true, canScheduleRelease: true, canViewBench: true,
   });

   const mk = (username: string, fullName: string, roleId: number, adminRoleId: number | null, reportsToId: number | null = null) =>
      prisma.user.create({ data: { username, fullName, passwordHash: hash, roleId, adminRoleId, reportsToId, email: `${username}@example.test` } });
   const hod = await mk("f2.hod", "Hana HeadOfDelivery", rHod.id, scorer.id);
   const dm = await mk("f2.dm", "Dev DevManager", rDm.id, scorer.id, hod.id);
   const mgmt = await mk("f2.mgmt", "Morgan Management", rMgmt.id, mgmtCaps.id);
   await mk("f2.admin", "Alex Admin", rAdmin.id, resAdmin.id);
   const tla = await mk("f2.tla", "Saim TL-A", rTl.id, scorer.id, dm.id);
   const tlb = await mk("f2.tlb", "Rizwan TL-B", rTl.id, scorer.id, dm.id);
   const tlc = await mk("f2.tlc", "Farhan TL-C", rTl.id, scorer.id, dm.id);
   const sami = await mk("f2.sami", "Muhammad Sami", rDev.id, null, dm.id);
   const shared = await mk("f2.shared", "Shared Sara", rDev.id, null, dm.id);
   const rafay = await mk("f2.rafay", "Abdul Rafay", rDev.id, null, dm.id);
   await mk("f2.bench", "Bench Ben", rDev.id, null, dm.id);
   void mgmt;

   const project = async (code: string, name: string, teams: { lead: number; name: string }[]) => {
      const p = await prisma.project.create({ data: { projectCode: code, name, status: "ACTIVE", developmentManagerUserId: dm.id } });
      await prisma.projectDevelopmentManagerPeriod.create({ data: { projectId: p.id, userId: dm.id, effectiveFrom: day(-120) } });
      const created = [] as { id: number; lead: number }[];
      for (const t of teams) created.push({ id: (await prisma.projectTeam.create({ data: { projectId: p.id, name: t.name, teamLeadUserId: t.lead } })).id, lead: t.lead });
      return { id: p.id, teams: created };
   };
   const artea = await project("ARTEA", "Artea", [{ lead: tla.id, name: "Team Saim" }, { lead: tlb.id, name: "Team Rizwan" }]);
   const cfg = await project("CFG", "CFG", [{ lead: tlb.id, name: "Team Rizwan CFG" }]);
   const cb = await project("CBBANK", "CB Bank", [{ lead: tlc.id, name: "Team Farhan" }]);
   const team = (p: typeof artea, lead: number) => p.teams.find((t) => t.lead === lead)!.id;

   const assign = (p: typeof artea, lead: number, userId: number, pct: number) => prisma.projectResourceAssignment.create({
      data: { projectId: p.id, projectTeamId: team(p, lead), teamLeadUserId: lead, userId, allocationPercentage: pct, projectRole: "Developer", startDate: day(-60), status: "ACTIVE", assignedByUserId: hod.id },
   });
   await assign(artea, tla.id, sami.id, 100);          // single project, TL-A
   await assign(artea, tlb.id, shared.id, 50);         // shared: Artea 50 + CFG 50
   await assign(cfg, tlb.id, shared.id, 50);
   await assign(cfg, tlb.id, rafay.id, 100);           // single project, TL-B

   await prisma.kpiTemplate.create({ data: { roleId: rDev.id, version: 1, status: "ACTIVE", effectiveFrom: day(-400), items: { create: [{ text: "Delivery", weight: 60, order: 1 }, { text: "Quality", weight: 40, order: 2 }] } } });
   // P0 is the current period. P1/P2 are later windows created (CLOSED-status placeholders) for the scenario roll.
   await prisma.reviewPeriod.create({ data: { type: "WEEKLY", label: "F2-P0", startDate: day(-3), endDate: day(4), status: "SCORING" } });
   console.log(JSON.stringify({ ids: { sami: sami.id, shared: shared.id, rafay: rafay.id, tla: tla.id, tlb: tlb.id, tlc: tlc.id, hod: hod.id, artea: artea.id, cfg: cfg.id, cb: cb.id, cbTeam: team(cb, tlc.id) } }));
}

main().finally(() => prisma.$disconnect());
