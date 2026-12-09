import { userRef } from "@/lib/selects";
/**
 * F4 — V1 release reconciliation. READ-ONLY: this module only reads. It has no session/auth dependency so the
 * release script (`scripts/v1-reconcile.ts`) and real-DB tests can both call it.
 *
 * Findings: PASS (checked and fine), WARNING (worth a person's attention, not a release stopper), BLOCKER (the
 * V1 operating model cannot work until fixed).
 */
import "server-only";
import fs from "node:fs";
import { prisma } from "@/lib/prisma";
import { getProjectReadiness } from "@/lib/project/readiness";
import { resolveEffectiveResourceContexts } from "@/lib/resource/effectiveContext";
import { decideScoringOwnership, ownershipDateForPeriod, type PersonRef } from "@/lib/performance/scoringOwnershipCore";
import { intervalsOverlap } from "@/lib/leave/leaveRules";
import { isValidTimezone } from "@/lib/timezone";

type FindingLevel = "PASS" | "WARNING" | "BLOCKER";
export interface Finding { level: FindingLevel; area: string; message: string; count?: number }

const pass = (area: string, message: string, count?: number): Finding => ({ level: "PASS", area, message, count });
const warn = (area: string, message: string, count?: number): Finding => ({ level: "WARNING", area, message, count });
const block = (area: string, message: string, count?: number): Finding => ({ level: "BLOCKER", area, message, count });

export interface ReconcileOptions {
   now?: Date;
   /** Optional main-allocation source + identity map, to flag Exit Path / unresolved people. */
   mainAllocationFile?: string;
   identityMapFile?: string;
   env?: Record<string, string | undefined>;
}

export async function runV1Reconciliation(options: ReconcileOptions = {}): Promise<Finding[]> {
   const now = options.now ?? new Date();
   const env = options.env ?? process.env;
   const findings: Finding[] = [];

   // ── Deployment configuration
   if (!env.APP_TIMEZONE) findings.push(warn("config", "APP_TIMEZONE is not set; 'today' follows the server timezone."));
   else if (!isValidTimezone(env.APP_TIMEZONE)) findings.push(block("config", `APP_TIMEZONE "${env.APP_TIMEZONE}" is not a valid IANA timezone.`));
   else findings.push(pass("config", `Organization timezone is ${env.APP_TIMEZONE}.`));

   if (!env.APP_URL) findings.push(warn("config", "APP_URL is not set; email links fall back to the built-in default host. Set it to this deployment's public URL."));
   else findings.push(pass("config", `Email links use ${env.APP_URL}.`));
   if (!env.SESSION_SECRET) findings.push(block("config", "SESSION_SECRET is not set."));
   if (!env.CRON_SECRET) findings.push(warn("config", "CRON_SECRET is not set; scheduled reminders cannot be authenticated."));
   if (!(env.SMTP_HOST && env.SMTP_PORT && env.SMTP_USER && env.SMTP_PASSWORD)) findings.push(warn("config", "SMTP is not configured; notifications stay in-app only."));
   if (env.AI_ENABLED === "true" && (env.AI_PROVIDER ?? "mock") === "mock") findings.push(warn("config", "XD Resource Portal AI is enabled with the mock provider."));

   // ── Users, roles, capabilities
   const [users, topRoleUsers, admins] = await Promise.all([
      prisma.user.findMany({ select: { id: true, username: true, isActive: true, isSuspended: true, roleId: true, reportsToId: true, isSuperAdmin: true, adminRoleId: true, role: { select: { isTopOfHierarchy: true } } } }),
      prisma.user.findMany({ where: { isActive: true, isSuspended: false, role: { isTopOfHierarchy: true } }, select: userRef }),
      prisma.user.count({ where: { isActive: true, isSuspended: false, OR: [{ isSuperAdmin: true }, { role: { canManageStaffRoles: true } }] } }),
   ]);
   const active = users.filter((user) => user.isActive);
   findings.push(pass("users", `${active.length} active users of ${users.length}.`, active.length));
   if (admins === 0) findings.push(block("capabilities", "No active Super Admin or user with canManageAdminRoles: nobody can administer roles."));
   else findings.push(pass("capabilities", `${admins} active administrator(s) can manage Admin Roles.`, admins));
   const noRole = active.filter((user) => user.roleId === null && !user.isSuperAdmin);
   if (noRole.length > 0) findings.push(warn("users", `${noRole.length} active user(s) have no Staff Role (they are not scored or scheduled).`, noRole.length));
   if (topRoleUsers.length === 0) findings.push(block("hierarchy", "No active user has a top-of-hierarchy Staff Role: shared resources cannot be scored and leave has no fallback approver."));
   else if (topRoleUsers.length > 1) findings.push(block("hierarchy", `${topRoleUsers.length} active users have a top-of-hierarchy Staff Role (${topRoleUsers.map((user) => user.fullName).join(", ")}); exactly one is required for shared-resource scoring and leave fallback.`, topRoleUsers.length));
   else findings.push(pass("hierarchy", `Exactly one Head of Delivery (${topRoleUsers[0].fullName}).`));
   const orphans = active.filter((user) => user.roleId !== null && !user.role?.isTopOfHierarchy && user.reportsToId === null);
   if (orphans.length > 0) findings.push(warn("hierarchy", `${orphans.length} active staff have no reporting manager (their leave requests fall back to the Head of Delivery).`, orphans.length));

   // ── Projects, leadership and assignment ownership
   const readiness = await getProjectReadiness(undefined, now);
   const blockedProjects = readiness.filter((row) => row.state === "BLOCKED");
   for (const row of blockedProjects) {
      for (const blocker of row.blockers) findings.push(block("projects", `${row.projectCode}: ${blocker.message}`, blocker.count));
   }
   findings.push(blockedProjects.length === 0
      ? pass("projects", `${readiness.length} project(s), all leadership-ready.`, readiness.length)
      : warn("projects", `${blockedProjects.length} of ${readiness.length} project(s) are BLOCKED (see blockers).`, blockedProjects.length));
   const plannedWithPeople = readiness.filter((row) => row.status === "PLANNED" && row.state === "READY");
   if (plannedWithPeople.length > 0) findings.push(warn("projects", `${plannedWithPeople.length} project(s) are READY but still PLANNED: activate them.`, plannedWithPeople.length));

   // ── Assignments, Bench, Shared
   const employees = active.filter((user) => user.roleId !== null).map((user) => user.id);
   const contexts = await resolveEffectiveResourceContexts(employees, now);
   let bench = 0, shared = 0, single = 0, over = 0;
   for (const context of contexts.values()) {
      if (context.isBench) bench++; else if (context.isShared) shared++; else single++;
      if (context.totalAllocation > 100) over++;
   }
   findings.push(pass("assignments", `Derived state: ${single} single-project, ${shared} shared, ${bench} bench.`, employees.length));
   if (over > 0) findings.push(warn("assignments", `${over} resource(s) are over-allocated (>100%).`, over));
   const inactiveAssigned = await prisma.projectResourceAssignment.count({ where: { user: { isActive: false }, status: { in: ["ACTIVE", "PLANNED", "RELEASE_SCHEDULED"] } } });
   if (inactiveAssigned > 0) findings.push(warn("assignments", `${inactiveAssigned} open assignment(s) belong to inactive users.`, inactiveAssigned));

   // ── Review periods and scoring ownership
   const openPeriods = await prisma.reviewPeriod.findMany({ where: { status: { in: ["OPEN", "SCORING", "APPROVAL"] } }, select: { id: true, label: true, startDate: true, endDate: true } });
   const current = openPeriods.filter((period) => period.startDate <= now && period.endDate > now);
   if (current.length > 1) findings.push(block("performance", `${current.length} open review periods overlap today (${current.map((p) => p.label).join(", ")}).`, current.length));
   else if (current.length === 0) findings.push(warn("performance", "No open review period contains today."));
   else {
      const period = current[0];
      const date = ownershipDateForPeriod(period);
      const scored = new Set((await prisma.weeklyScore.findMany({ where: { reviewPeriodId: period.id }, select: { targetUserId: true } })).map((row) => row.targetUserId));
      const pending = employees.filter((id) => !scored.has(id));
      const byId = new Map(active.map((user) => [user.id, user]));
      const details = await prisma.user.findMany({ where: { id: { in: pending } }, select: { id: true, reportsTo: { select: { id: true, fullName: true, isActive: true, isSuspended: true } } } });
      const detailById = new Map(details.map((row) => [row.id, row]));
      const hod: PersonRef[] = topRoleUsers.map((user) => ({ userId: user.id, fullName: user.fullName }));
      const ctx = await resolveEffectiveResourceContexts(pending, date);
      let unresolved = 0, missingTl = 0;
      for (const id of pending) {
         const context = ctx.get(id);
         if (!context || !byId.get(id)) continue;
         const manager = detailById.get(id)?.reportsTo ?? null;
         const result = decideScoringOwnership({ targetUserId: id, ownershipDate: date, context, hodCandidates: hod, fallbackManager: manager ? { userId: manager.id, fullName: manager.fullName, isActive: manager.isActive && !manager.isSuspended } : null });
         if (result.status === "UNRESOLVED" && result.code !== "NO_FALLBACK_MANAGER") { unresolved++; if (result.code === "NO_RESPONSIBLE_TEAM_LEAD" || result.code === "TEAM_LEAD_INACTIVE" || result.code === "TEAM_LEAD_NOT_LEADING_PROJECT") missingTl++; }
      }
      if (unresolved > 0) findings.push(block("performance", `${period.label}: ${unresolved} person(s) cannot be scored (${missingTl} because of Team Lead ownership).`, unresolved));
      else findings.push(pass("performance", `${period.label}: every unscored person has a resolvable scoring owner.`, pending.length));
   }

   // ── KPI templates: employee roles that are scored need an active template, otherwise nobody in that role can be scored.
   const scoredRoleIds = [...new Set(active.filter((user) => user.roleId !== null && !user.role?.isTopOfHierarchy).map((user) => user.roleId as number))];
   const templates = await prisma.kpiTemplate.findMany({ where: { status: "ACTIVE", roleId: { in: scoredRoleIds } }, select: { roleId: true, effectiveFrom: true, effectiveUntil: true, items: { select: { id: true }, take: 1 } } });
   const usable = new Set(templates.filter((t) => (!t.effectiveFrom || t.effectiveFrom <= now) && (!t.effectiveUntil || t.effectiveUntil > now) && t.items.length > 0).map((t) => t.roleId));
   const untemplated = scoredRoleIds.filter((id) => !usable.has(id));
   if (untemplated.length > 0) {
      const names = await prisma.role.findMany({ where: { id: { in: untemplated } }, select: { name: true } });
      findings.push(block("performance", `${untemplated.length} employee role(s) with active staff have no active KPI template, so nobody in them can be scored: ${names.map((role) => role.name).slice(0, 6).join(", ")}${names.length > 6 ? "…" : ""}.`, untemplated.length));
   } else findings.push(pass("performance", "Every scored employee role has an active KPI template.", scoredRoleIds.length));

   // ── Scoring owners need the Performance capability that opens the scoring pages (ownership alone is not enough).
   const canScore = { OR: [{ isSuperAdmin: true }, { role: { canViewPerformanceDetail: true } }, { role: { canManagePerformance: true } }] };
   if (topRoleUsers.length === 1) {
      const hodCanScore = await prisma.user.count({ where: { id: topRoleUsers[0].id, ...canScore } });
      if (hodCanScore === 0) findings.push(block("performance", `${topRoleUsers[0].fullName} (Head of Delivery) lacks the Performance capability needed to open scoring work, so shared resources cannot be scored. Add canViewPerformanceDetail to their Admin Role.`));
      else findings.push(pass("performance", "The Head of Delivery can open scoring work."));
   }
   const leadRows = await prisma.projectTeam.findMany({ where: { active: true, teamLeadUserId: { not: null }, teamLead: { isActive: true } }, select: { teamLeadUserId: true, project: { select: { status: true } } } });
   const leadIds = [...new Set(leadRows.filter((row) => row.project.status !== "COMPLETED" && row.project.status !== "CANCELLED").map((row) => row.teamLeadUserId as number))];
   if (leadIds.length > 0) {
      const capable = await prisma.user.count({ where: { id: { in: leadIds }, ...canScore } });
      if (capable < leadIds.length) findings.push(block("performance", `${leadIds.length - capable} of ${leadIds.length} active Team Lead(s) lack the Performance capability (canViewPerformanceDetail) to open their scoring work.`, leadIds.length - capable));
      else findings.push(pass("performance", "Every active Team Lead can open scoring work.", leadIds.length));
   }

   // ── Leave
   const [leaveTypes, pendingLeave, effectiveLeave] = await Promise.all([
      prisma.leaveType.count({ where: { active: true } }),
      prisma.leaveRequest.findMany({ where: { status: "PENDING" }, select: { id: true, approver: { select: { isActive: true, isSuspended: true } } } }),
      prisma.leaveRequest.findMany({ where: { status: { in: ["PENDING", "APPROVED"] }, endDate: { gte: new Date(now.getTime() - 86_400_000) } }, select: { id: true, userId: true, startDate: true, endDate: true, startPortion: true, endPortion: true } }),
   ]);
   if (leaveTypes === 0) findings.push(warn("leave", "No active leave type: nobody can request leave."));
   else findings.push(pass("leave", `${leaveTypes} active leave type(s).`, leaveTypes));
   const stuck = pendingLeave.filter((row) => !row.approver || !row.approver.isActive || row.approver.isSuspended);
   if (stuck.length > 0) findings.push(warn("leave", `${stuck.length} pending leave request(s) have an inactive or missing approver.`, stuck.length));
   let overlaps = 0;
   const byUser = new Map<number, typeof effectiveLeave>();
   for (const row of effectiveLeave) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
   for (const rows of byUser.values()) for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) if (intervalsOverlap(rows[i], rows[j])) overlaps++;
   if (overlaps > 0) findings.push(block("leave", `${overlaps} overlapping pending/approved leave pair(s) exist.`, overlaps));
   else findings.push(pass("leave", "No overlapping pending/approved leave."));

   // ── Main allocation source cross-check (optional)
   if (options.mainAllocationFile && fs.existsSync(options.mainAllocationFile)) {
      const source = JSON.parse(fs.readFileSync(options.mainAllocationFile, "utf8")) as { resources: { employeeId: string; migrationAction: string }[]; unresolvedNewResources: unknown[] };
      const map: Record<string, string> = options.identityMapFile && fs.existsSync(options.identityMapFile) ? JSON.parse(fs.readFileSync(options.identityMapFile, "utf8")) : {};
      const leaving = source.resources.filter((row) => row.migrationAction === "EXIT_PATH" || row.migrationAction === "RESIGNED_NO_ASSIGNMENT");
      const stillActive = leaving.filter((row) => map[row.employeeId] && active.some((user) => user.username === map[row.employeeId]));
      if (stillActive.length > 0) findings.push(warn("migration", `${stillActive.length} Exit Path / resigned employee(s) are still active accounts.`, stillActive.length));
      if (source.unresolvedNewResources.length > 0) findings.push(warn("migration", `${source.unresolvedNewResources.length} new/unresolved employee name(s) in the main allocation are not onboarded (never auto-created).`, source.unresolvedNewResources.length));
   }
   return findings;
}

export const summarize = (findings: Finding[]) => ({
   pass: findings.filter((f) => f.level === "PASS").length,
   warning: findings.filter((f) => f.level === "WARNING").length,
   blocker: findings.filter((f) => f.level === "BLOCKER").length,
});
