/**
 * XOne — Authoritative Main Allocation Migration
 *
 * Source of truth:
 *   scripts/data/main_allocation_migration.json
 *
 * POLICY
 * ------
 * - The user-provided MAIN allocation matrix overrides the earlier August project column.
 * - Employee identity is employeeId / E. No. only.
 * - New/unresolved names are NOT auto-created.
 * - Employees absent from the main matrix remain Bench.
 * - TO_BE_ALLOCATED, EXIT_PATH and RESIGNED_NO_ASSIGNMENT create no active assignment.
 * - Parenthetical date notes are preserved as metadata only.
 * - Multi-project allocation percentages are never invented.
 * - Project assignments MUST use XOne's validated Resource command/service.
 * - No raw Prisma assignment insert is allowed.
 *
 * This script does NOT reset or clear the DB. Run only after the fresh schema migration
 * and employee/master-data migration are complete.
 *
 * Dry run:
 *   XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true \
 *   XONE_MIGRATION_DRY_RUN=true \
 *   MIGRATION_EFFECTIVE_DATE=2026-09-24 \
 *   npx tsx scripts/import/migrate-main-allocation.ts
 *
 * Write:
 *   XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true \
 *   XONE_MIGRATION_DRY_RUN=false \
 *   MIGRATION_EFFECTIVE_DATE=2026-09-24 \
 *   npx tsx scripts/import/migrate-main-allocation.ts
 */

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { createProject, updateProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { evaluateProductionLoadGuard, type DryRunEvidence } from "@/lib/migration/productionLoadGuard";

type MigrationAction =
  | "ASSIGN"
  | "MANUAL_SPLIT_REQUIRED"
  | "TO_BE_ALLOCATED"
  | "EXIT_PATH"
  | "BENCH_NOT_IN_MAIN_ALLOCATION"
  | "RESIGNED_NO_ASSIGNMENT";

type ResourceRow = {
  employeeId: string;
  employeeName: string;
  targetProjectCode: string;
  targetProjectName: string;
  allocationPercent: number | null;
  migrationAction: MigrationAction;
  sourceNote: string;
  channel: "Web" | "Mobile" | "Backend" | "HOD";
  augRating: number;
  designation: string;
  source: string;
};

type MigrationFile = {
  metadata: Record<string, unknown>;
  projects: Array<{ code: string; name: string }>;
  resources: ResourceRow[];
  unresolvedNewResources: Array<{
    name: string;
    projectCode: string;
    projectName: string;
    dateOrStatusNote: string;
    reason: string;
  }>;
  demandPlaceholders: Array<{
    bucket: string;
    placeholder: string;
    note: string;
  }>;
};

type UserRef = {
  id: number;
  employeeId: string;
  fullName?: string | null;
  active?: boolean;
};

type ProjectRef = {
  id: number | string;
  code: string;
  name: string;
};

type ProjectRoleRef = {
  id: string;
  name: string;
};

type ExistingAssignmentRef = {
  id: number;
};

// -----------------------------------------------------------------------------
// Guard / config
// -----------------------------------------------------------------------------

const ALLOW = process.env.XONE_ALLOW_MAIN_ALLOCATION_MIGRATION === "true";
const DRY_RUN = process.env.XONE_MIGRATION_DRY_RUN !== "false";
const NODE_ENV = process.env.NODE_ENV ?? "development";
// Supervised production mode (additive only). Every condition is checked by evaluateProductionLoadGuard; see .xone/XONE_V1_PRODUCTION_DATA_LOAD.md.
const PROD = process.env.XONE_PRODUCTION_DATA_LOAD === "true";
const effectiveDateRaw = process.env.MIGRATION_EFFECTIVE_DATE;

if (!ALLOW) {
  throw new Error(
    "Migration blocked. Set XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true explicitly."
  );
}

if (NODE_ENV === "production") {
  throw new Error("Main allocation migration is blocked in NODE_ENV=production.");
}

if (!effectiveDateRaw) {
  throw new Error(
    "MIGRATION_EFFECTIVE_DATE is required. Do not infer an assignment start date."
  );
}

const effectiveDate = new Date(`${effectiveDateRaw}T00:00:00.000Z`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDateRaw) || Number.isNaN(effectiveDate.getTime()) || effectiveDate.toISOString().slice(0, 10) !== effectiveDateRaw) {
  throw new Error(`Invalid MIGRATION_EFFECTIVE_DATE: ${effectiveDateRaw}`);
}

// Bulk migration is a local data operation, not authorization to email every
// assigned employee. The command still writes in-app notifications and audits.
if (!DRY_RUN) {
  process.env.SMTP_HOST = "";
  process.env.SMTP_USER = "";
  process.env.SMTP_PASSWORD = "";
}

const sourceFile =
  process.env.XONE_MAIN_ALLOCATION_FILE ??
  path.resolve(process.cwd(), "scripts/data/main_allocation_migration.json");

const sourceBytes = fs.readFileSync(sourceFile);
const sourceSha256 = crypto.createHash("sha256").update(sourceBytes).digest("hex");
const source = JSON.parse(sourceBytes.toString("utf8")) as MigrationFile;

// XOne User has no employeeId column. An explicit employeeId -> unique username
// mapping is therefore mandatory; names are never used for identity matching.
const identityMapPath = process.env.XONE_EMPLOYEE_ID_MAP_FILE;
const identityMap = identityMapPath
  ? JSON.parse(fs.readFileSync(identityMapPath, "utf8")) as Record<string, string>
  : {};
const sourceEmployeeIds = new Set(source.resources.map((row) => row.employeeId));
const mappedUsernames = new Set<string>();
for (const [employeeId, username] of Object.entries(identityMap)) {
  const normalizedUsername = username?.trim().toLowerCase();
  if (!sourceEmployeeIds.has(employeeId) || !normalizedUsername || username !== username.trim() || mappedUsernames.has(normalizedUsername)) {
    throw new Error(`Invalid or duplicate employee identity mapping for ${employeeId}.`);
  }
  mappedUsernames.add(normalizedUsername);
}

async function assertProductionPrerequisites(): Promise<void> {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const database = url.pathname.slice(1);
  const env = process.env;
  const backupFile = env.XONE_BACKUP_FILE;
  const backupBytes = backupFile && fs.existsSync(backupFile) ? fs.readFileSync(backupFile) : null;
  const dryRunPath = env.XONE_DRYRUN_REPORT;
  let dryRun: DryRunEvidence | null = null;
  if (dryRunPath && fs.existsSync(dryRunPath)) {
    try { dryRun = JSON.parse(fs.readFileSync(dryRunPath, "utf8")) as DryRunEvidence; } catch { dryRun = null; }
  }
  const migrations = await prisma.$queryRaw<Array<{ applied: bigint; failed: bigint }>>`
    SELECT SUM(CASE WHEN finished_at IS NOT NULL AND rolled_back_at IS NULL THEN 1 ELSE 0 END) AS applied,
           SUM(CASE WHEN finished_at IS NULL AND rolled_back_at IS NULL THEN 1 ELSE 0 END) AS failed FROM _prisma_migrations`;
  const expectedMigrations = fs.readdirSync(path.resolve(process.cwd(), "prisma/migrations"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  const [topUsers, totalUsers] = await Promise.all([
    prisma.user.count({ where: { isActive: true, isSuspended: false, role: { isTopOfHierarchy: true } } }),
    prisma.user.count(),
  ]);
  const result = evaluateProductionLoadGuard({
    env, database, host: url.hostname, effectiveDate: effectiveDateRaw!, sourceSha256,
    backupSha256: backupBytes && backupBytes.length > 0 ? crypto.createHash("sha256").update(backupBytes).digest("hex") : null,
    backupModifiedAt: backupFile && backupBytes ? fs.statSync(backupFile).mtime : null,
    dryRun, now: new Date(), activeTopOfHierarchyUsers: topUsers, totalUsers,
    migrationsComplete: Number(migrations[0]?.applied ?? 0) === expectedMigrations && Number(migrations[0]?.failed ?? 0) === 0,
  }, { requireDryRunEvidence: !DRY_RUN });
  if (!result.ok) throw new Error(`Production data load refused:\n - ${result.failures.join("\n - ")}`);
  console.log(`Production guard passed for database ${database}${DRY_RUN ? " (dry run)" : " (WRITE)"}.`);
}

function assertWritePrerequisites(): void {
  if (PROD) return; // production mode is validated asynchronously by assertProductionPrerequisites()
  if (DRY_RUN) return;
  const url = new URL(process.env.DATABASE_URL ?? "");
  const activeLocal = url.pathname === "/kpi_scorecard" && process.env.XONE_RESET_VERIFIED === "true";
  // Guarded disposable databases only (explicit flag required): the original preflight DB and F4 verification DBs.
  const disposablePreflight = (url.pathname === "/xone_verify_main_allocation_preflight" || /^\/xone_f4_[A-Za-z0-9_]+$/.test(url.pathname)) &&
    process.env.XONE_MIGRATION_VERIFY === "true";
  if (!(["localhost", "127.0.0.1", "::1"].includes(url.hostname)) ||
      process.env.XONE_DUMMY_DATA !== "true" || (!activeLocal && !disposablePreflight)) {
    throw new Error("Write mode requires the confirmed local reset or guarded disposable preflight with explicit dummy-data flag.");
  }
  if (!identityMapPath || Object.keys(identityMap).length !== 87) {
    throw new Error("Write mode requires an explicit mapping for all 87 employee IDs.");
  }
  const manifestPath = path.resolve(process.cwd(), ".xone/pre-reset-backup-manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    source: { database: string };
    files: Record<string, { path: string; sha256: string }>;
  };
  if (manifest.source.database !== "kpi_scorecard") throw new Error("Backup manifest target mismatch.");
  for (const item of Object.values(manifest.files)) {
    const bytes = fs.readFileSync(item.path);
    if (bytes.length === 0 || crypto.createHash("sha256").update(bytes).digest("hex") !== item.sha256) {
      throw new Error(`Backup prerequisite failed for ${item.path}.`);
    }
  }
}

// -----------------------------------------------------------------------------
// XOne repository adapter layer
// -----------------------------------------------------------------------------
//
// Wire these functions to the CURRENT XOne repository.
//
// CRITICAL:
// createValidatedAssignment MUST call the hardened XOne Resource assignment
// command/service so interval-capacity, project/team, user-state, lifecycle,
// operational audit and overallocation rules remain enforced.
//
// Do NOT replace it with prisma.assignment.create().
// -----------------------------------------------------------------------------

async function findUserByEmployeeId(employeeId: string): Promise<UserRef | null> {
  const username = identityMap[employeeId];
  if (!username) return null;
  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, username: true, fullName: true, isActive: true, isSuspended: true },
  });
  return user ? { id: user.id, employeeId, fullName: user.fullName, active: user.isActive && !user.isSuspended } : null;
}

async function upsertProjectByCode(input: {
  code: string;
  name: string;
}): Promise<ProjectRef> {
  const existing = await prisma.project.findUnique({ where: { projectCode: input.code } });
  if (existing) {
    if (existing.status === "CANCELLED" || existing.status === "COMPLETED") {
      throw new Error(`Project ${input.code} is terminal and cannot receive assignments.`);
    }
    // Production mode never renames an existing project; a name difference is reported instead.
    if (PROD && existing.name !== input.name) console.warn(`Project ${input.code} exists as "${existing.name}" (source says "${input.name}"); name left unchanged.`);
    const saved = existing.name === input.name || PROD ? existing : await updateProject(existing.id, { name: input.name });
    return { id: saved.id, code: saved.projectCode, name: saved.name };
  }
  const saved = await createProject({ projectCode: input.code, name: input.name });
  return { id: saved.id, code: saved.projectCode, name: saved.name };
}

async function ensureProjectRole(name: string): Promise<ProjectRoleRef> {
  // XOne represents ProjectRole as the assignment.projectRole string, not a
  // separate catalog/table. Keep its value exact and validate field length.
  if (!name || name.length > 191) throw new Error(`Invalid Project Role: ${name}`);
  return { id: name, name };
}

async function findEquivalentAssignment(input: {
  userId: UserRef["id"];
  projectId: ProjectRef["id"];
  startDate: Date;
  projectRole: string;
  migrationReference: string;
}): Promise<ExistingAssignmentRef | null> {
  const existing = await prisma.projectResourceAssignment.findMany({
    where: { userId: input.userId, projectId: Number(input.projectId), startDate: input.startDate },
  });
  const match = existing.find((row) =>
    row.notes?.startsWith(`${input.migrationReference}\n`) &&
    row.projectRole === input.projectRole && row.allocationPercentage === 100 &&
    (row.status === "ACTIVE" || row.status === "PLANNED" || row.status === "RELEASE_SCHEDULED")
  );
  if (match) return { id: match.id };
  if (existing.length > 0) throw new Error("Same employee/project/date already exists without equivalent migration identity or state.");
  return null;
}

async function createValidatedAssignment(input: {
  userId: UserRef["id"];
  projectId: ProjectRef["id"];
  projectRoleId: ProjectRoleRef["id"];
  allocationPercent: number;
  startDate: Date;
  migrationReference: string;
  sourceNote: string;
}): Promise<{ id: string | number }> {
  const result = await createAssignment({
    userId: input.userId,
    projectId: Number(input.projectId),
    projectRole: input.projectRoleId,
    allocationPercentage: input.allocationPercent,
    startDate: input.startDate,
    notes: `${input.migrationReference}\nSource note: ${input.sourceNote || "none"}`,
  });
  if (!result.assignment) throw new Error("Validated assignment command returned no assignment.");
  return { id: result.assignment.id };
}

// Optional: persist source metadata only if XOne has an approved metadata field.
// Do not turn augRating into a KPI score.
async function persistSourceMetadata(_input: {
  user: UserRef;
  channel: ResourceRow["channel"];
  augRating: number;
  designation: string;
  sourceNote: string;
}): Promise<void> {
  void _input; // Source JSON remains the metadata record; schema has no generic rating field.
  return;
}

// -----------------------------------------------------------------------------
// Canonical policy
// -----------------------------------------------------------------------------

const EXPECTED_PROJECTS = [
  "ARTEA",
  "CB_BANK",
  "MAURITANIA",
  "MMG",
  "CFG",
  "CAB",
  "WIFAK",
  "SUPPORT",
  "DIB",
];

function roleFor(row: ResourceRow): string {
  // Preserve explicit leadership designations when supplied by the source master.
  if (row.designation === "Head Of Delivery") return "Head of Delivery";
  if (row.designation === "Development Manager") return "Development Manager";
  if (row.designation === "Sr Team Lead") return "Sr Team Lead";
  if (row.designation === "Team Lead") return "Team Lead";

  if (row.channel === "HOD") return "Head of Delivery";
  return row.channel;
}

function preflight(data: MigrationFile) {
  const projectCodes = new Set(data.projects.map((p) => p.code));
  for (const code of EXPECTED_PROJECTS) {
    if (!projectCodes.has(code)) {
      throw new Error(`Required project missing from migration source: ${code}`);
    }
  }

  if (data.projects.length !== 9) {
    throw new Error(`Expected exactly 9 project shells, found ${data.projects.length}.`);
  }

  const ids = new Set<string>();
  for (const row of data.resources) {
    if (!row.employeeId) throw new Error(`Missing employeeId for ${row.employeeName}`);
    // One employee may have multiple resource rows only for an intentional
    // MANUAL_SPLIT_REQUIRED multi-project case.
    if (ids.has(row.employeeId)) {
      const all = data.resources.filter((r) => r.employeeId === row.employeeId);
      if (!all.every((r) => r.migrationAction === "MANUAL_SPLIT_REQUIRED")) {
        throw new Error(
          `Duplicate employeeId ${row.employeeId} outside manual split policy.`
        );
      }
    }
    ids.add(row.employeeId);

    if (row.migrationAction === "ASSIGN") {
      if (!row.targetProjectCode || row.allocationPercent !== 100) {
        throw new Error(
          `ASSIGN row ${row.employeeId} must have a project and 100% allocation.`
        );
      }
    }

    if (
      ["TO_BE_ALLOCATED", "EXIT_PATH", "BENCH_NOT_IN_MAIN_ALLOCATION", "RESIGNED_NO_ASSIGNMENT"]
        .includes(row.migrationAction)
    ) {
      if (row.targetProjectCode || row.allocationPercent !== 0) {
        throw new Error(
          `No-assignment row ${row.employeeId} must have blank project and 0%.`
        );
      }
    }
  }

  const uniqueEmployeeIds = new Set(data.resources.map((r) => r.employeeId));
  if (uniqueEmployeeIds.size !== 87) {
    throw new Error(
      `Expected all 87 prior-master employees accounted for; found ${uniqueEmployeeIds.size}.`
    );
  }

  if (data.unresolvedNewResources.length === 0) {
    console.warn("No unresolved main-allocation names were reported; verify source.");
  }
}

type Outcome =
  | "PROJECT_READY"
  | "ASSIGNED"
  | "SKIPPED_EXISTING"
  | "NO_ASSIGNMENT"
  | "MANUAL_SPLIT_REQUIRED"
  | "MISSING_USER"
  | "INACTIVE_ASSIGNED_USER"
  | "FAILED";

type Result = {
  employeeId?: string;
  employeeName?: string;
  projectCode?: string;
  action?: string;
  outcome: Outcome;
  detail?: string;
};

function writeReport(results: Result[], writeBlockedReason?: string): string {
  const counts: Record<string, number> = {};
  for (const row of results) counts[row.outcome] = (counts[row.outcome] ?? 0) + 1;
  const sourceActionCounts: Record<string, number> = {};
  for (const row of source.resources) sourceActionCounts[row.migrationAction] = (sourceActionCounts[row.migrationAction] ?? 0) + 1;
  const reportPath = path.resolve(process.cwd(), process.env.XONE_MIGRATION_REPORT_PATH ?? ".xone/main-allocation-migration-results.json");
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generatedAt: new Date().toISOString(),
    database: new URL(process.env.DATABASE_URL ?? "").pathname.slice(1),
    dummyData: process.env.XONE_DUMMY_DATA === "true",
    mode: DRY_RUN ? "DRY_RUN" : "WRITE",
    productionMode: PROD,
    sourceSha256,
    effectiveDate: effectiveDateRaw,
    sourceEmployeeIds: sourceEmployeeIds.size,
    mappedEmployeeIds: Object.keys(identityMap).length,
    writeBlockedReason: writeBlockedReason ?? null,
    counts,
    sourceActionCounts,
    sourceRows: source.resources.map((row) => ({
      employeeId: row.employeeId, employeeName: row.employeeName,
      action: row.migrationAction, projectCode: row.targetProjectCode,
      allocationPercent: row.allocationPercent, projectRole: roleFor(row),
      sourceNote: row.sourceNote,
    })),
    manualSplits: source.resources.filter((row) => row.migrationAction === "MANUAL_SPLIT_REQUIRED"),
    specialNoAssignment: source.resources.filter((row) =>
      ["TO_BE_ALLOCATED", "EXIT_PATH", "BENCH_NOT_IN_MAIN_ALLOCATION", "RESIGNED_NO_ASSIGNMENT"].includes(row.migrationAction)),
    unresolvedNewResources: source.unresolvedNewResources,
    demandPlaceholders: source.demandPlaceholders,
    results,
  }, null, 2));
  console.table(Object.entries(counts).map(([outcome, count]) => ({ outcome, count })));
  console.log(`Report written: ${reportPath}`);
  return reportPath;
}

async function main() {
  preflight(source);
  assertWritePrerequisites();
  if (PROD) await assertProductionPrerequisites();
  if (!DRY_RUN && !PROD) {
    const migrationRows = await prisma.$queryRaw<Array<{ applied: bigint; failed: bigint }>>`
      SELECT
        SUM(CASE WHEN finished_at IS NOT NULL AND rolled_back_at IS NULL THEN 1 ELSE 0 END) AS applied,
        SUM(CASE WHEN finished_at IS NULL AND rolled_back_at IS NULL THEN 1 ELSE 0 END) AS failed
      FROM _prisma_migrations
    `;
    const expected = fs.readdirSync(path.resolve(process.cwd(), "prisma/migrations"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).length;
    if (Number(migrationRows[0]?.applied ?? 0) !== expected || Number(migrationRows[0]?.failed ?? 0) !== 0) {
      throw new Error(`Write blocked: migration history is not clean and complete (${expected} expected).`);
    }
  }

  console.log("XOne authoritative main allocation migration");
  console.log(`Mode: ${DRY_RUN ? "DRY_RUN" : "WRITE"}`);
  console.log(`Effective date: ${effectiveDateRaw}`);
  console.log(`Known employee master represented: 87`);
  console.log(`Unresolved/new source names: ${source.unresolvedNewResources.length}`);
  console.log(`Demand placeholders: ${source.demandPlaceholders.length}`);

  const results: Result[] = [];
  const projectByCode = new Map<string, ProjectRef>();

  // Pre-resolve all known employees. Never fuzzy-match names.
  const userByEmployeeId = new Map<string, UserRef>();
  const uniqueRows = new Map<string, ResourceRow>();
  for (const row of source.resources) {
    if (!uniqueRows.has(row.employeeId)) uniqueRows.set(row.employeeId, row);
  }

  for (const [employeeId, row] of uniqueRows.entries()) {
    const user = await findUserByEmployeeId(employeeId);
    if (!user) {
      results.push({
        employeeId,
        employeeName: row.employeeName,
        outcome: "MISSING_USER",
        detail: "No exact employeeId match in XOne User master.",
      });
      continue;
    }
    userByEmployeeId.set(employeeId, user);
  }

  // Never start project or assignment writes if the exact master identity
  // mapping is incomplete, or if any safe assignee is inactive/suspended.
  if (!DRY_RUN && !PROD) {
    const missing = 87 - userByEmployeeId.size;
    const inactive = source.resources.filter((row) => row.migrationAction === "ASSIGN" && userByEmployeeId.get(row.employeeId)?.active === false).length;
    if (missing || inactive) {
      const reason = `${missing} missing employee IDs and ${inactive} inactive safe assignees`;
      writeReport(results, reason);
      throw new Error(`Write blocked before all project/assignment changes: ${reason}.`);
    }
  }

  const existingProjects = await prisma.project.findMany({
    where: { projectCode: { in: source.projects.map((project) => project.code) } },
    select: { projectCode: true, name: true, status: true },
  });
  const existingProjectByCode = new Map(existingProjects.map((project) => [project.projectCode, project]));
  const terminalProjects = existingProjects.filter((project) => project.status === "CANCELLED" || project.status === "COMPLETED");
  if (!DRY_RUN && terminalProjects.length) {
    const reason = `Existing portfolio codes have terminal state: ${terminalProjects.map((project) => project.projectCode).join(", ")}`;
    writeReport(results, reason);
    throw new Error(`Write blocked before all project/assignment changes: ${reason}.`);
  }

  // Project shells exist even when no resolved resource can be assigned.
  for (const project of source.projects) {
    const saved = DRY_RUN
      ? { id: `DRY:${project.code}`, ...project }
      : await upsertProjectByCode(project);
    projectByCode.set(project.code, saved);
    const prior = existingProjectByCode.get(project.code);
    results.push({
      projectCode: project.code,
      outcome: prior?.status === "CANCELLED" || prior?.status === "COMPLETED" ? "FAILED" : "PROJECT_READY",
      detail: prior ? `Existing ${prior.name} (${prior.status}); target ${project.name}` : `New shell ${project.name}`,
    });
  }

  // Report unresolved/new names; do not create them.
  for (const unresolved of source.unresolvedNewResources) {
    console.warn(
      `UNRESOLVED NEW RESOURCE: ${unresolved.name} -> ${unresolved.projectCode || unresolved.dateOrStatusNote}`
    );
  }

  for (const row of source.resources) {
    const user = userByEmployeeId.get(row.employeeId);
    if (!user) continue;

    await persistSourceMetadata({
      user,
      channel: row.channel,
      augRating: row.augRating,
      designation: row.designation,
      sourceNote: row.sourceNote,
    });

    if (
      ["TO_BE_ALLOCATED", "EXIT_PATH", "BENCH_NOT_IN_MAIN_ALLOCATION", "RESIGNED_NO_ASSIGNMENT"]
        .includes(row.migrationAction)
    ) {
      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        action: row.migrationAction,
        outcome: "NO_ASSIGNMENT",
        detail:
          row.migrationAction === "EXIT_PATH"
            ? "No active assignment; account lifecycle is NOT changed automatically."
            : row.migrationAction === "RESIGNED_NO_ASSIGNMENT"
            ? "Explicitly marked resigned; no active assignment; account lifecycle is NOT changed automatically."
            : "No active project assignment; resource remains derived Bench/unallocated.",
      });
      continue;
    }

    if (row.migrationAction === "MANUAL_SPLIT_REQUIRED") {
      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        projectCode: row.targetProjectCode,
        action: row.migrationAction,
        outcome: "MANUAL_SPLIT_REQUIRED",
        detail:
          "Resource appears in multiple projects and no allocation split was supplied. No assignment created.",
      });
      continue;
    }

    if (user.active === false) {
      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        projectCode: row.targetProjectCode,
        outcome: "INACTIVE_ASSIGNED_USER",
        detail: "Source requires assignment but matched user is inactive.",
      });
      continue;
    }

    const project = projectByCode.get(row.targetProjectCode);
    if (!project) {
      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        projectCode: row.targetProjectCode,
        outcome: "FAILED",
        detail: "Canonical project not resolved.",
      });
      continue;
    }

    if (DRY_RUN) {
      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        projectCode: row.targetProjectCode,
        action: row.migrationAction,
        outcome: "ASSIGNED",
        detail: `DRY RUN: 100% as ${roleFor(row)}; source note=${row.sourceNote || "none"}`,
      });
      continue;
    }

    try {
      const role = await ensureProjectRole(roleFor(row));

      const existing = await findEquivalentAssignment({
        userId: user.id,
        projectId: project.id,
        startDate: effectiveDate,
        projectRole: role.name,
        migrationReference: `MAIN-ALLOCATION:${row.employeeId}:${row.targetProjectCode}`,
      });

      if (existing) {
        results.push({
          employeeId: row.employeeId,
          employeeName: row.employeeName,
          projectCode: row.targetProjectCode,
          outcome: "SKIPPED_EXISTING",
          detail: `Existing assignment ${existing.id}`,
        });
        continue;
      }

      const assignment = await createValidatedAssignment({
        userId: user.id,
        projectId: project.id,
        projectRoleId: role.id,
        allocationPercent: 100,
        startDate: effectiveDate,
        migrationReference: `MAIN-ALLOCATION:${row.employeeId}:${row.targetProjectCode}`,
        sourceNote: row.sourceNote,
      });

      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        projectCode: row.targetProjectCode,
        outcome: "ASSIGNED",
        detail: `Assignment ${assignment.id}; 100%; role=${roleFor(row)}`,
      });
    } catch (error) {
      results.push({
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        projectCode: row.targetProjectCode,
        outcome: "FAILED",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const reportPath = writeReport(results);

  const blockers = results.filter((r) =>
    (PROD ? ["FAILED"] : ["MISSING_USER", "INACTIVE_ASSIGNED_USER", "FAILED"]).includes(r.outcome)
  );

  if (blockers.length > 0) {
    throw new Error(
      `Migration has ${blockers.length} blocking/manual-review outcomes. Review ${reportPath}.`
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
