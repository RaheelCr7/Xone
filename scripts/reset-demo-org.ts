/**
 * Resets the LOCAL demo database (kpi_scorecard on localhost) to a clean test organisation:
 * 1 CDO, 1 Head of Delivery, 4 Development Managers, 100 developers (30 frontend, 10 full stack, 30 mobile, 30 backend).
 * Level = staff Role (Junior Developer / Developer / Senior Developer / Team Lead); discipline = User.discipline. No departments.
 * Keeps: Super Admin (raheel), Full Admin role, skills, leave types, holidays, notification settings, scoring policy.
 *   XONE_CONFIRM_RESET=yes DEMO_PASSWORD=... npx tsx --env-file=.env --conditions react-server scripts/reset-demo-org.ts
 * Refuses anything except localhost / kpi_scorecard.
 */
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import type { Discipline } from "../src/generated/prisma/client";

const url = process.env.DATABASE_URL ?? "";
if (!/^mysql:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\/kpi_scorecard(\?|$)/.test(url)) throw new Error("Refusing: DATABASE_URL must be the local kpi_scorecard database.");
if (process.env.XONE_CONFIRM_RESET !== "yes") throw new Error("Set XONE_CONFIRM_RESET=yes to wipe the local demo data.");
const PASSWORD = process.env.DEMO_PASSWORD ?? "";
if (PASSWORD.length < 12) throw new Error("Set DEMO_PASSWORD (12+ chars).");

const CLEAR = ["AIInteraction", "ApprovalStep", "AuditLog", "Concern", "LeaveRequest", "Notification", "NotificationPreference", "PerformanceEvidence",
  "PostAppreciation", "Post", "ProjectDevelopmentManagerPeriod", "ProjectResourceAssignment", "ProjectTeam", "Project", "RateLimitBucket", "ResourceNote",
  "ResourceRequestCandidate", "ResourceRequestSkill", "ResourceRequest", "ScoreItem", "WeeklyScore", "ReviewPeriod", "UserSkill", "KpiTemplateItem",
  "KpiTemplate", "Kpi"];

async function main() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
    for (const table of CLEAR) await tx.$executeRawUnsafe(`DELETE FROM \`${table}\``);
    await tx.$executeRawUnsafe("DELETE FROM `User` WHERE id <> (SELECT id FROM (SELECT id FROM `User` WHERE username='raheel') x)");
    await tx.$executeRawUnsafe("DELETE FROM `Role`");
    await tx.$executeRawUnsafe("DELETE FROM `Department`");
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
  }, { timeout: 60000 });

  await prisma.user.update({ where: { username: "raheel" }, data: { reportsToId: null, roleId: null, departmentId: null, isActive: true, isSuspended: false } });

  const mkRole = (name: string, top = false) => prisma.role.create({ data: { name, isTopOfHierarchy: top, warningPolicyApplies: !top } });
  const roles = {
    hod: await mkRole("Head of Delivery", true), cdo: await mkRole("CDO"), dm: await mkRole("Development Manager"), tl: await mkRole("Team Lead"),
    sr: await mkRole("Senior Developer"), dev: await mkRole("Developer"), jr: await mkRole("Junior Developer"),
  };
  for (const [key, role] of Object.entries(roles)) {
    if (key === "hod") continue;
    await prisma.kpiTemplate.create({ data: { roleId: role.id, version: 1, status: "ACTIVE", effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
      items: { create: [{ text: "Delivery", weight: 40, order: 1 }, { text: "Quality", weight: 40, order: 2 }, { text: "Collaboration", weight: 20, order: 3 }] } } });
  }

  const ai = { canUseAI: true, canUseAIResourceQuery: true, canUseAIPerformanceQuery: true, canUseAIProjectQuery: true, canUseAIForecastQuery: true };
  const mgmt = { canViewProjects: true, canViewResources: true, canViewAllResources: true, canViewBench: true, canViewForecast: true, canViewCapacity: true, canViewAllLeave: true,
    canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewPerformanceHistory: true, canViewSkillsMatrix: true, canViewUtilization: true, canViewAllRequests: true, ...ai };
  const admin = (name: string, caps: Record<string, boolean>) => prisma.adminRole.upsert({ where: { name }, update: caps, create: { name, ...caps } });
  const aHod = await admin("Head of Delivery", { ...mgmt, canCreateProjects: true, canEditProjects: true, canManageProjectTeams: true, canAssignResources: true, canEditAssignment: true,
    canScheduleRelease: true, canManageRequests: true, canProposeCandidates: true, canCreateRequest: true, canManagePerformance: true, canViewAuditLog: true, canManageLeaveTypes: true, canManageSkills: true });
  const aCdo = await admin("CDO", { ...mgmt, canManagePerformance: true, canViewAuditLog: true, canViewDemandAnalytics: true });
  const aDm = await admin("Development Manager", { canViewProjects: true, canViewResources: true, canViewPerformanceDetail: true, canViewPerformanceSummary: true, canCreateRequest: true, ...ai });
  const aDev = await admin("Employee", { canUseAI: true });

  const mk = (username: string, fullName: string, roleId: number, adminRoleId: number, discipline: Discipline | null, reportsToId: number | null) =>
    prisma.user.create({ data: { username, fullName, passwordHash: hash, roleId, adminRoleId, discipline, reportsToId, email: `${username}@example.test` } });
  const cdo = await mk("cdo", "Chief Delivery Officer", roles.cdo.id, aCdo.id, null, null);
  const hod = await mk("hod", "Head of Delivery", roles.hod.id, aHod.id, null, cdo.id);
  const dms = [];
  for (let i = 1; i <= 4; i++) dms.push(await mk(`dm${i}`, `Development Manager ${i}`, roles.dm.id, aDm.id, null, hod.id));

  // Level is the staff role (30% Junior, 40% Developer, 30% Senior); discipline is a separate tag.
  const groups: { prefix: string; n: number; managers: typeof dms; discipline: (i: number) => Discipline }[] = [
    { prefix: "web", n: 40, managers: [dms[0], dms[1]], discipline: (i) => (i <= 30 ? "FRONTEND" : "FULL_STACK") },
    { prefix: "mob", n: 30, managers: [dms[2]], discipline: () => "MOBILE" },
    { prefix: "be", n: 30, managers: [dms[3]], discipline: () => "BACKEND" },
  ];
  let count = 0;
  for (const g of groups) {
    for (let i = 1; i <= g.n; i++) {
      const slot = (i - 1) % 10;
      const level = slot < 3 ? roles.jr : slot < 7 ? roles.dev : roles.sr;
      const manager = g.managers[Math.floor(((i - 1) / g.n) * g.managers.length)];
      const nn = String(i).padStart(2, "0");
      await mk(`${g.prefix}${nn}`, `${g.prefix === "web" ? "Web" : g.prefix === "mob" ? "Mobile" : "Backend"} Dev ${nn}`, level.id, aDev.id, g.discipline(i), manager.id);
      count++;
    }
  }
  console.log(`done: 1 CDO, 1 HOD, ${dms.length} DMs, ${count} developers`);
}
main().finally(() => prisma.$disconnect());
