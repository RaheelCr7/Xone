/** Restore the backed-up local master and add clearly synthetic demo accounts. */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

type Master = {
  departments: Array<{ id: number; name: string }>;
  roles: Array<{ id: number; name: string; isTopOfHierarchy: boolean; warningPolicyApplies: boolean; notificationsEnabled: boolean }>;
  users: Array<{
    id: number; fullName: string; username: string; passwordHash: string; email: string | null;
    phoneNumber: string | null; isAdmin: boolean; isSuperAdmin: boolean; bootstrapKey: string | null;
    sessionVersion: number; isActive: boolean; isSuspended: boolean;
    roleId: number | null; departmentId: number | null; reportsToId: number | null; adminRoleId: number | null;
  }>;
  adminRoles: Array<Record<string, unknown> & { id: number; name: string }>;
  skills: Array<Record<string, unknown> & { id: number; code: string; createdBy: number | null; updatedBy: number | null }>;
  userSkills: Array<{
    userId: number; skillId: number; proficiencyLevel: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
    yearsExperience: number; isPrimary: boolean; lastUsedDate: string | null; notes: string | null;
  }>;
};

const root = process.cwd();
const url = new URL(process.env.DATABASE_URL ?? "");
const database = url.pathname.slice(1);
const shadow = database === "xone_verify_main_allocation_preflight";
const active = database === "kpi_scorecard";
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname) || (!shadow && !active)) {
  throw new Error("Dummy seed requires the verified local active or preflight database.");
}
if (process.env.XONE_DUMMY_DATA !== "true" || (shadow && process.env.XONE_MIGRATION_VERIFY !== "true") || (active && process.env.XONE_RESET_VERIFIED !== "true")) {
  throw new Error("Dummy seed guard flags are missing.");
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, ".xone/pre-reset-backup-manifest.json"), "utf8")) as {
  source: { database: string };
  files: { databaseDump: { path: string; sha256: string }; masterExport: { path: string; sha256: string } };
};
if (manifest.source.database !== "kpi_scorecard") throw new Error("Backup target mismatch.");
for (const item of Object.values(manifest.files)) {
  const bytes = fs.readFileSync(item.path);
  if (!bytes.length || createHash("sha256").update(bytes).digest("hex") !== item.sha256) throw new Error("Backup hash mismatch.");
}
const master = JSON.parse(fs.readFileSync(manifest.files.masterExport.path, "utf8")) as Master;
const source = JSON.parse(fs.readFileSync(path.join(root, "scripts/data/main_allocation_migration.json"), "utf8")) as {
  resources: Array<{ employeeId: string; channel: string; designation: string }>;
};
const sourceById = new Map(source.resources.map((row) => [row.employeeId, row]));
if (sourceById.size !== 87 || master.users.length === 0 || master.users.filter((user) => user.isSuperAdmin).length !== 1) {
  throw new Error("Unexpected source cardinality or explicit Super Admin count in master export.");
}

const credentialsPath = path.join(root, ".xone/backups/demo-admin-credentials.json");
fs.mkdirSync(path.dirname(credentialsPath), { recursive: true, mode: 0o700 });
if (!fs.existsSync(credentialsPath)) {
  fs.writeFileSync(credentialsPath, JSON.stringify({ username: "demo_admin", password: randomBytes(24).toString("base64url") }, null, 2), { mode: 0o600, flag: "wx" });
}
const credentials = JSON.parse(fs.readFileSync(credentialsPath, "utf8")) as { username: string; password: string };

function mappedId(map: Map<number, number>, old: number | null): number | null {
  if (old == null) return null;
  const current = map.get(old);
  if (!current) throw new Error(`Missing restored relation for old ID ${old}.`);
  return current;
}

async function main() {
  const counts = await Promise.all([prisma.user.count(), prisma.project.count(), prisma.projectResourceAssignment.count()]);
  if (counts.some((count) => count !== 0)) throw new Error(`Seed requires an empty migrated database; found ${counts.join("/")} users/projects/assignments.`);
  const inaccessiblePasswordHash = await bcrypt.hash(randomBytes(40).toString("base64url"), 12);
  const demoAdminHash = await bcrypt.hash(credentials.password, 12);
  const identityMap: Record<string, string> = {};
  await prisma.$transaction(async (tx) => {
    const departments = new Map<number, number>();
    for (const old of master.departments) {
      const created = await tx.department.create({ data: { name: old.name } });
      departments.set(old.id, created.id);
    }
    const roles = new Map<number, number>();
    for (const old of master.roles) {
      const created = await tx.role.create({ data: { name: old.name, isTopOfHierarchy: old.isTopOfHierarchy, warningPolicyApplies: old.warningPolicyApplies, notificationsEnabled: old.notificationsEnabled } });
      roles.set(old.id, created.id);
    }
    const adminRoles = new Map<number, number>();
    for (const old of master.adminRoles) {
      const { id, createdAt, updatedAt, ...data } = old;
      void createdAt; void updatedAt;
      const created = await tx.adminRole.create({ data: data as never });
      adminRoles.set(id, created.id);
    }
    const users = new Map<number, number>();
    for (const old of master.users) {
      const created = await tx.user.create({ data: {
        fullName: old.fullName, username: old.username, passwordHash: old.passwordHash,
        email: old.email, phoneNumber: old.phoneNumber, isAdmin: old.isAdmin,
        isSuperAdmin: old.isSuperAdmin, bootstrapKey: old.bootstrapKey,
        sessionVersion: old.sessionVersion + 1, isActive: old.isActive, isSuspended: old.isSuspended,
        roleId: mappedId(roles, old.roleId), departmentId: mappedId(departments, old.departmentId),
        adminRoleId: mappedId(adminRoles, old.adminRoleId), reportsToId: null,
      } });
      users.set(old.id, created.id);
    }
    for (const old of master.users) {
      if (old.reportsToId != null) await tx.user.update({ where: { id: mappedId(users, old.id)! }, data: { reportsToId: mappedId(users, old.reportsToId) } });
    }
    const skills = new Map<number, number>();
    for (const old of master.skills) {
      const { id, createdAt, updatedAt, createdBy, updatedBy, ...data } = old;
      void createdAt; void updatedAt;
      const created = await tx.skill.create({ data: { ...data, createdBy: mappedId(users, createdBy), updatedBy: mappedId(users, updatedBy) } as never });
      skills.set(id, created.id);
    }
    for (const old of master.userSkills) {
      await tx.userSkill.create({ data: {
        userId: mappedId(users, old.userId)!, skillId: mappedId(skills, old.skillId)!,
        proficiencyLevel: old.proficiencyLevel, yearsExperience: old.yearsExperience,
        isPrimary: old.isPrimary, lastUsedDate: old.lastUsedDate ? new Date(old.lastUsedDate) : null,
        notes: old.notes,
      } });
    }
    await tx.user.create({ data: { fullName: "Demo Administrator", username: credentials.username, passwordHash: demoAdminHash, isAdmin: true, isSuperAdmin: true } });
    const channelDepartments = new Map<string, number>();
    for (const channel of ["Web", "Mobile", "Backend", "HOD"]) {
      const created = await tx.department.create({ data: { name: `Demo ${channel}` } });
      channelDepartments.set(channel, created.id);
    }
    const dummyRoles = new Map<string, number>();
    for (const roleName of ["Demo Developer", "Demo Team Lead", "Demo Sr Team Lead", "Demo Development Manager", "Demo Head of Delivery"]) {
      const created = await tx.role.create({ data: { name: roleName } });
      dummyRoles.set(roleName, created.id);
    }
    for (const [employeeId, row] of sourceById) {
      const username = `demo_${employeeId.toLowerCase()}`;
      const title = row.designation === "Head Of Delivery" ? "Demo Head of Delivery"
        : row.designation === "Development Manager" ? "Demo Development Manager"
        : row.designation === "Sr Team Lead" ? "Demo Sr Team Lead"
        : row.designation === "Team Lead" ? "Demo Team Lead" : "Demo Developer";
      await tx.user.create({ data: {
        fullName: `Demo Resource ${employeeId}`, username, passwordHash: inaccessiblePasswordHash,
        roleId: dummyRoles.get(title), departmentId: channelDepartments.get(row.channel),
        isActive: true, isAdmin: false, isSuperAdmin: false,
      } });
      identityMap[employeeId] = username;
    }
  }, { timeout: 120_000 });
  const mapPath = path.join(root, "scripts/data/main_allocation_identity_map.json");
  fs.writeFileSync(mapPath, JSON.stringify(identityMap, null, 2) + "\n", { mode: 0o600 });
  const after = await Promise.all([prisma.user.count(), prisma.department.count(), prisma.role.count(), prisma.adminRole.count(), prisma.skill.count(), prisma.userSkill.count()]);
  if (after[0] !== master.users.length + 88 || after[1] !== master.departments.length + 4 || after[2] !== master.roles.length + 5 || after[3] !== master.adminRoles.length || after[4] !== master.skills.length || after[5] !== master.userSkills.length) {
    throw new Error(`Master reconciliation failed: ${after.join("/")}`);
  }
  process.stdout.write(JSON.stringify({ database, restoredUsers: master.users.length, dummyResources: 87, demoAdmin: 1, counts: after, identityMapPath: mapPath, credentialPath: credentialsPath }) + "\n");
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
