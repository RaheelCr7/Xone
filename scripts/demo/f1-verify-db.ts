/**
 * F1 reconciliation. Reads a DISPOSABLE xone_f1_* database (never writes) and checks the
 * Project & Resource operating-model invariants plus the F2 context contract.
 *   DATABASE_URL=mysql://.../xone_f1_verify npx tsx --conditions react-server scripts/demo/f1-verify-db.ts
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { prisma } from "../../src/lib/prisma";
import { resolveEffectiveResourceContext } from "../../src/lib/resource/effectiveContext";
import { MAX_TEAM_LEADS_PER_PROJECT } from "../../src/lib/projectLeadershipRules";

const url = process.env.DATABASE_URL ?? "";
if (!/\/xone_f1_[A-Za-z0-9_]+(\?|$)/.test(url)) throw new Error("Refusing to run: DATABASE_URL must target a disposable xone_f1_* database.");

const checks: { name: string; pass: boolean; detail?: unknown }[] = [];
const check = (name: string, pass: boolean, detail?: unknown) => checks.push({ name, pass, detail });
const day = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

async function main() {
   const [projects, assignments, periods] = await Promise.all([
      prisma.project.findMany({ include: { teams: true } }),
      prisma.projectResourceAssignment.findMany(),
      prisma.projectDevelopmentManagerPeriod.findMany(),
   ]);

   for (const project of projects) {
      const leads = new Set(project.teams.filter((t) => t.active && t.teamLeadUserId !== null).map((t) => t.teamLeadUserId));
      check(`project ${project.projectCode}: at most ${MAX_TEAM_LEADS_PER_PROJECT} Team Leads`, leads.size <= MAX_TEAM_LEADS_PER_PROJECT, leads.size);
      const open = periods.filter((p) => p.projectId === project.id && p.effectiveTo === null);
      check(`project ${project.projectCode}: at most one open Development Manager period`, open.length <= 1, open.length);
      if (project.developmentManagerUserId !== null) {
         check(`project ${project.projectCode}: current DM matches its open period`, open.length === 1 && open[0].userId === project.developmentManagerUserId);
      }
      if (project.status === "ACTIVE" && project.projectCode !== "LEGACY") {
         check(`project ${project.projectCode}: ACTIVE has a DM and 1..5 Team Leads`, project.developmentManagerUserId !== null && leads.size >= 1 && leads.size <= 5);
      }
   }

   const teamById = new Map(projects.flatMap((p) => p.teams).map((t) => [t.id, t]));
   for (const a of assignments) {
      if (a.teamLeadUserId !== null && a.projectTeamId !== null) {
         const team = teamById.get(a.projectTeamId);
         check(`assignment #${a.id}: Team Lead belongs to a team of the SAME project`, team?.projectId === a.projectId && team.teamLeadUserId === a.teamLeadUserId);
      }
      if (a.predecessorAssignmentId !== null && a.status !== "CANCELLED") {
         const pred = assignments.find((x) => x.id === a.predecessorAssignmentId)!;
         check(`assignment #${a.id}: predecessor #${pred.id} ends exactly when it starts (no gap, no overlap)`, pred.plannedReleaseDate?.getTime() === a.startDate.getTime());
         check(`assignment #${a.id}: predecessor #${pred.id} keeps its own Team Lead snapshot`, pred.teamLeadUserId !== null);
      }
   }

   // Capacity: nobody is over 100% at any assignment boundary unless an explicit, audited confirmation exists.
   const confirmed = new Set((await prisma.auditLog.findMany({ where: { action: "RESOURCE_OVERALLOCATION_CONFIRMED" } })).map((row) => row.targetUserId));
   const userIds = [...new Set(assignments.map((a) => a.userId))];
   for (const userId of userIds) {
      const instants = new Set<number>();
      for (const a of assignments.filter((x) => x.userId === userId)) {
         for (const d of [a.startDate, a.plannedReleaseDate, a.actualReleaseDate]) if (d) instants.add(d.getTime());
      }
      let max = 0;
      for (const t of instants) {
         const ctx = await resolveEffectiveResourceContext(userId, new Date(t));
         max = Math.max(max, ctx.totalAllocation);
      }
      check(`user ${userId}: max allocation ${max}% is <=100 or explicitly confirmed`, max <= 100 || confirmed.has(userId), max);
   }

   // F2 contract samples.
   const sami = await prisma.user.findUniqueOrThrow({ where: { username: "f1.sami" } });
   const rafay = await prisma.user.findUniqueOrThrow({ where: { username: "f1.rafay" } });
   const dev3 = await prisma.user.findUniqueOrThrow({ where: { username: "f1.dev3" } });
   const dev4 = await prisma.user.findUniqueOrThrow({ where: { username: "f1.dev4" } });
   const samiNow = await resolveEffectiveResourceContext(sami.id, day(0));
   const samiAfter = await resolveEffectiveResourceContext(sami.id, day(20));
   check("F2: Sami today -> Artea under Saim", samiNow.assignments.length === 1 && samiNow.assignments[0].responsibleTeamLead?.fullName === "Saim TeamLead", samiNow.assignments.map((a) => a.responsibleTeamLead));
   check("F2: Sami after the Team Lead change -> same project under Rizwan", samiAfter.assignments.length === 1 && samiAfter.assignments[0].responsibleTeamLead?.fullName === "Rizwan TeamLead" && samiAfter.assignments[0].projectCode === "ARTEA", samiAfter.assignments.map((a) => a.responsibleTeamLead));
   const rafayHist = await resolveEffectiveResourceContext(rafay.id, day(-60));
   check("F2: Rafay 60 days ago -> historical Artea assignment, Saim as lead, Ali as Development Manager",
      rafayHist.assignments.some((a) => a.responsibleTeamLead?.fullName === "Saim TeamLead" && a.developmentManager?.fullName === "Ali DevManager"), rafayHist.assignments);
   const rafayLater = await resolveEffectiveResourceContext(rafay.id, day(40));
   check("F2: Rafay after the move -> CB Bank under Farhan", rafayLater.assignments.length === 1 && rafayLater.assignments[0].projectCode === "CBBANK" && rafayLater.assignments[0].responsibleTeamLead?.fullName === "Farhan TeamLead", rafayLater.assignments.map((a) => a.projectCode));
   const dev3Now = await resolveEffectiveResourceContext(dev3.id, day(0));
   check("F2: Dev Three is Shared across two projects", dev3Now.isShared && dev3Now.assignments.length >= 2, { total: dev3Now.totalAllocation });
   const dev4Now = await resolveEffectiveResourceContext(dev4.id, day(0));
   check("F2: Dev Four today -> Artea only, with the CB Bank assignment listed as future", dev4Now.assignments.length === 1 && dev4Now.assignments[0].projectCode === "ARTEA" && dev4Now.futureAssignments.some((a) => a.projectCode === "CBBANK"), { current: dev4Now.assignments.map((a) => a.projectCode), future: dev4Now.futureAssignments.map((a) => a.projectCode) });
   const dev4Boundary = await resolveEffectiveResourceContext(dev4.id, (await prisma.projectResourceAssignment.findFirstOrThrow({ where: { userId: dev4.id, project: { projectCode: "CBBANK" } } })).startDate);
   check("F2: on the hand-over instant Dev Four is on CB Bank only (not shared, no overlap)", dev4Boundary.assignments.length === 1 && dev4Boundary.assignments[0].projectCode === "CBBANK" && !dev4Boundary.isShared, dev4Boundary.assignments.map((a) => a.projectCode));
   const nobody = await resolveEffectiveResourceContext((await prisma.user.findUniqueOrThrow({ where: { username: "f1.tlc" } })).id, day(0));
   check("F2: an unassigned person is Bench (derived, not stored)", nobody.isBench && nobody.totalAllocation === 0);

   const audit = await prisma.auditLog.groupBy({ by: ["action"], _count: { _all: true }, where: { OR: [{ action: { startsWith: "RESOURCE_" } }, { action: { startsWith: "PROJECT_" } }] } });
   for (const action of ["RESOURCE_ASSIGNED", "RESOURCE_MOVED", "RESOURCE_TEAM_LEAD_CHANGED", "RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED", "RESOURCE_RELEASE_SCHEDULED", "PROJECT_DEVELOPMENT_MANAGER_CHANGED", "PROJECT_TEAM_LEAD_ADDED"]) {
      check(`audit: ${action} recorded`, audit.some((row) => row.action === action));
   }

   const failed = checks.filter((c) => !c.pass);
   const summary = { database: url.replace(/:[^:@/]+@/, ":***@"), total: checks.length, passed: checks.length - failed.length, failed: failed.length, checks };
   const out = process.env.F1_VERIFY_OUT;
   if (out) writeFileSync(out, JSON.stringify(summary, null, 2));
   console.log(JSON.stringify({ ...summary, checks: undefined, failedChecks: failed }, null, 2));
   if (failed.length > 0) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect());
