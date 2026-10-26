/**
 * Clears the demo org and imports the real allocation data from scripts/data/real-allocation.json
 * (extracted from "Resource_Allocation V1.xlsx"): 8 real projects, ~108 real people (one duplicate
 * name across sheets is deduped, kept in their first-listed project), each assigned at 100%.
 *
 * No usernames/emails/passwords/hierarchy were in the source file, so these are generated:
 *   - username: firstname.lastname (lowercase, deduped with a numeric suffix on collision)
 *   - temp password: shared, printed once at the end — everyone should change it on first login
 *   - manager: everyone reports to a new "raheel.rehman" (Head of Delivery, top of hierarchy),
 *     since no real reporting lines were given — a placeholder until real ones are set
 *   - "Unit" -> Staff Role mapping is a best-effort guess (see UNIT_ROLE below) — review and correct
 *     in Admin -> Users afterward, especially "Management" entries.
 * "Shared" and "Bench" sheet people get no project assignment (shared/bench by design).
 *
 * Keeps: Super Admin (raheel), skills, leave types, holidays, notification settings, scoring policy.
 *   XONE_CONFIRM_RESET=yes npx tsx --env-file=.env --conditions react-server scripts/import/import-real-allocation.ts
 */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";
import { createProject } from "../../src/lib/resourceProjects";
import { createAssignment } from "../../src/lib/resourceAssignments";

const url = process.env.DATABASE_URL ?? "";
const isLocal = /^mysql:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\/kpi_scorecard(\?|$)/.test(url);
const ALLOWED_REMOTE_HOST = process.env.XONE_ALLOW_REMOTE_RESET_HOST ?? "";
const isAllowedRemote = ALLOWED_REMOTE_HOST !== "" && url.includes(`@${ALLOWED_REMOTE_HOST}`) && url.includes("/kpi_scorecard");
if (!isLocal && !isAllowedRemote) throw new Error("Refusing: DATABASE_URL must be the local kpi_scorecard database (or an explicitly allowed remote host).");
if (process.env.XONE_CONFIRM_RESET !== "yes") throw new Error("Set XONE_CONFIRM_RESET=yes to wipe existing data.");

const TEMP_PASSWORD = process.env.REAL_IMPORT_PASSWORD ?? "XoneWelcome2026!";

interface SourceRow { sheet: string; employeeName: string; unit: string | null; project: string | null }
const SOURCE: SourceRow[] = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../data/real-allocation.json"), "utf8"));

// Sheet name -> real project name/code (BPM's sheet lists "Mauritania" as the project value; CB Bank's rows say "CB ").
const PROJECT_SHEETS: Record<string, { name: string; code: string }> = {
  "Artea": { name: "Artea", code: "ARTEA" },
  "CAB": { name: "CAB", code: "CAB" },
  "CB Bank": { name: "CB Bank", code: "CBBANK" },
  "CFG": { name: "CFG", code: "CFG" },
  "MMG": { name: "MMG", code: "MMG" },
  "Support": { name: "Support", code: "SUPPORT" },
  "WIFAK": { name: "WIFAK", code: "WIFAK" },
  "BPM": { name: "BPM", code: "BPM" },
};

// "Unit" -> staff Role name. Best-effort; review afterward, especially "Management".
const UNIT_ROLE: Record<string, string> = {
  "Software Engineering": "Developer",
  "Quality Assurance": "SQA Engineer",
  "Project Management": "Project Manager",
  "Business Analysis": "Business Analyst",
  "Management": "Development Manager",
  "Infrastructure": "Infrastructure Engineer",
  "Experience Mgmt": "Exp Designer",
  "Digital Banking": "Digital Banking Specialist",
};

const CLEAR = ["AIInteraction", "ApprovalStep", "AuditLog", "Concern", "LeaveRequest", "Notification", "NotificationPreference", "PerformanceEvidence",
  "PostAppreciation", "Post", "ProjectDevelopmentManagerPeriod", "ProjectResourceAssignment", "ProjectTeam", "Project", "RateLimitBucket", "ResourceNote",
  "ResourceRequestCandidate", "ResourceRequestSkill", "ResourceRequest", "ScoreItem", "WeeklyScore", "ReviewPeriod", "UserSkill", "KpiTemplateItem",
  "KpiTemplate", "Kpi"];

function usernameFor(fullName: string, taken: Set<string>): string {
  const parts = fullName.toLowerCase().replace(/[^a-z\s.-]/g, "").trim().split(/\s+/);
  const base = parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1]}` : parts[0];
  let candidate = base;
  let n = 2;
  while (taken.has(candidate)) candidate = `${base}${n++}`;
  taken.add(candidate);
  return candidate;
}

async function main() {
  const hash = await bcrypt.hash(TEMP_PASSWORD, 10);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
    for (const table of CLEAR) await tx.$executeRawUnsafe(`DELETE FROM \`${table}\``);
    await tx.$executeRawUnsafe("DELETE FROM `User` WHERE id <> (SELECT id FROM (SELECT id FROM `User` WHERE username='raheel') x)");
    await tx.$executeRawUnsafe("DELETE FROM `Role`");
    await tx.$executeRawUnsafe("DELETE FROM `Department`");
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
  }, { timeout: 60000 });

  await prisma.user.upsert({
    where: { username: "raheel" },
    update: { reportsToId: null, roleId: null, departmentId: null, isActive: true, isSuspended: false },
    create: { username: "raheel", fullName: "Raheel", passwordHash: hash, isSuperAdmin: true, isAdmin: true, isActive: true },
  });

  const dept = {
    mgmt: await prisma.department.create({ data: { name: "Management" } }),
    delivery: await prisma.department.create({ data: { name: "Project Delivery" } }),
    pm: await prisma.department.create({ data: { name: "Project Management" } }),
    bu: await prisma.department.create({ data: { name: "Business Unit" } }),
  };

  const roleDept: Record<string, keyof typeof dept> = {
    "Head of Delivery": "mgmt", "Development Manager": "delivery", "Developer": "delivery",
    "Project Manager": "pm", "Business Analyst": "bu", "SQA Engineer": "bu",
    "Infrastructure Engineer": "bu", "Exp Designer": "bu", "Digital Banking Specialist": "bu",
  };
  const roleNames = ["Head of Delivery", ...new Set(Object.values(UNIT_ROLE))];
  const roles = new Map<string, { id: number; departmentId: number | null }>();
  for (const name of roleNames) {
    const role = await prisma.role.create({ data: { name, isTopOfHierarchy: name === "Head of Delivery", departmentId: dept[roleDept[name]].id } });
    roles.set(name, role);
    if (name !== "Head of Delivery") {
      await prisma.kpiTemplate.create({ data: { roleId: role.id, version: 1, status: "ACTIVE", effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
        items: { create: [{ text: "Delivery", weight: 40, order: 1 }, { text: "Quality", weight: 40, order: 2 }, { text: "Collaboration", weight: 20, order: 3 }] } } });
    }
  }

  const employeeAdmin = await prisma.adminRole.upsert({ where: { name: "Employee" }, update: {}, create: { name: "Employee", canUseAI: true } });
  const dmAdmin = await prisma.adminRole.upsert({ where: { name: "Development Manager" }, update: {}, create: { name: "Development Manager", canViewProjects: true, canViewResources: true, canViewPerformanceDetail: true, canViewPerformanceSummary: true, canCreateRequest: true, canUseAI: true } });
  const hodAdmin = await prisma.adminRole.upsert({ where: { name: "Head of Delivery" }, update: {}, create: {
    name: "Head of Delivery",
    canViewProjects: true, canViewResources: true, canViewAllResources: true, canViewBench: true, canViewForecast: true, canViewCapacity: true, canViewAllLeave: true,
    canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewPerformanceHistory: true, canCreateProjects: true, canEditProjects: true,
    canManageProjectTeams: true, canAssignResources: true, canEditAssignment: true, canScheduleRelease: true, canManageRequests: true, canProposeCandidates: true,
    canCreateRequest: true, canManagePerformance: true, canViewAuditLog: true, canManageLeaveTypes: true, canManageSkills: true, canUseAI: true,
  } });

  const hod = await prisma.user.create({ data: {
    username: "raheel.rehman", fullName: "Raheel Rehman", passwordHash: hash,
    roleId: roles.get("Head of Delivery")!.id, adminRoleId: hodAdmin.id, isActive: true,
  } });

  // Dedupe: a name appearing on more than one sheet is kept only in the first sheet it's listed on.
  const seen = new Set<string>();
  const rows = SOURCE.filter((row) => {
    if (row.employeeName === "Raheel Rehman") return false; // already created above as the HOD.
    if (seen.has(row.employeeName)) return false;
    seen.add(row.employeeName);
    return true;
  });

  const taken = new Set<string>(["raheel", "raheel.rehman"]);
  const userIdByName = new Map<string, number>();
  let created = 0;
  for (const row of rows) {
    const roleName = row.unit && UNIT_ROLE[row.unit] ? UNIT_ROLE[row.unit] : "Developer";
    const role = roles.get(roleName)!;
    const adminRoleId = roleName === "Development Manager" ? dmAdmin.id : employeeAdmin.id;
    const username = usernameFor(row.employeeName, taken);
    const user = await prisma.user.create({ data: {
      username, fullName: row.employeeName, passwordHash: hash,
      roleId: role.id, adminRoleId, departmentId: role.departmentId, reportsToId: hod.id, isActive: true,
    } });
    userIdByName.set(row.employeeName, user.id);
    created++;
  }
  console.log(`Created ${created} real users (+ 1 Head of Delivery). Temp password for all: ${TEMP_PASSWORD}`);

  const projects = new Map<string, { id: number; projectCode: string }>();
  for (const sheet of Object.keys(PROJECT_SHEETS)) {
    const { name, code } = PROJECT_SHEETS[sheet];
    const project = await createProject({ projectCode: code, name, developmentManagerUserId: hod.id });
    projects.set(sheet, project);
    console.log(`${code}: created (id ${project.id}).`);
  }

  let assigned = 0, unassigned = 0;
  for (const row of rows) {
    const project = PROJECT_SHEETS[row.sheet];
    if (!project) { unassigned++; continue; } // Shared / Bench sheets: intentionally no assignment.
    const userId = userIdByName.get(row.employeeName)!;
    const projectRecord = projects.get(row.sheet)!;
    await createAssignment({ projectId: projectRecord.id, userId, allocationPercentage: 100, assignedByUserId: hod.id });
    assigned++;
  }
  console.log(`Assigned ${assigned} to projects, ${unassigned} left unassigned (Shared/Bench sheets, and the Head of Delivery).`);
}

main().finally(() => prisma.$disconnect());
