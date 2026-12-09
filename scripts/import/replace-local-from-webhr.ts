/** Local-only replacement using the captured WebHR directory. No mail or access grants. */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient, Prisma } from "../../src/generated/prisma/client";

type Employee = { page: number; fullName: string; email: string; jobTitle: string; department: string; reportsTo: string | null };
const sourcePath = ".xone/webhr-employees.source.json";
const raw = readFileSync(sourcePath, "utf8");
const source = JSON.parse(raw) as { expectedRecords: number; employees: Employee[] };
const url = new URL(process.env.WEBHR_TARGET_DATABASE_URL ?? process.env.DATABASE_URL ?? "");
const database = url.pathname.slice(1);
if (!["127.0.0.1", "localhost"].includes(url.hostname) || !["xone_local", "xone_webhr_import_verify"].includes(database) || process.env.NODE_ENV === "production") throw Error("Only the named local databases are supported.");
const apply = process.argv.includes("--apply");
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
if (source.expectedRecords !== 164 || source.employees.length !== 164) throw Error("Expected all 164 source entries.");
for (let page = 1; page <= 5; page++) if (source.employees.filter(e => e.page === page).length !== (page === 5 ? 4 : 40)) throw Error("Incomplete directory pagination.");
const employees: Employee[] = [];
const duplicates: { name: string; email: string }[] = [];
for (const e of source.employees) {
  if (!e.fullName || !e.jobTitle || !e.department || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) throw Error("Invalid source employee.");
  const previous = employees.find(p => norm(p.email) === norm(e.email));
  if (previous) {
    if (["fullName", "jobTitle", "department", "reportsTo"].some(k => norm(String(previous[k as keyof Employee] ?? "")) !== norm(String(e[k as keyof Employee] ?? "")))) throw Error("Conflicting employee records share an email.");
    duplicates.push({ name: e.fullName, email: e.email });
  } else employees.push(e);
}
if (new Set(employees.map(e => norm(e.fullName))).size !== employees.length) throw Error("Ambiguous reporting names require resolution.");
const byName = new Map(employees.map(e => [norm(e.fullName), e]));
for (const e of employees) {
  const visited = new Set<string>();
  let current: Employee | undefined = e;
  while (current) {
    const name = norm(current.fullName);
    if (visited.has(name)) throw Error("Cycle in source reporting hierarchy.");
    visited.add(name);
    current = current.reportsTo ? byName.get(norm(current.reportsTo)) : undefined;
  }
}
const unresolved = employees.filter(e => e.reportsTo && !byName.has(norm(e.reportsTo))).map(e => ({ employee: e.fullName, manager: e.reportsTo }));
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
const allowedDeletes = new Set(["User", "Department", "WeeklyScore", "ApprovalStep", "ScoreItem", "PerformanceEvidence", "Post", "PostAppreciation", "Concern", "ProjectResourceAssignment", "ResourceRequest", "ResourceRequestCandidate", "ResourceRequestSkill", "UserSkill", "UserProjectScope", "ProjectDevelopmentManagerPeriod", "ResourceNote", "AIInteraction", "LeaveRequest", "Notification", "NotificationPreference", "ProjectDepartment"]);
const quote = (s: string) => { if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(s)) throw Error("Unexpected schema identifier."); return `\`${s}\``; };

async function main() {
  if (await prisma.auditLog.count({ where: { action: "LOCAL_WEBHR_DIRECTORY_REPLACED" } })) throw Error("This database has already been replaced from WebHR; refusing to erase subsequent work.");
  const backup = JSON.parse(readFileSync(".xone/webhr-backup.json", "utf8"));
  if (!backup.verified || createHash("sha256").update(readFileSync(backup.path)).digest("hex") !== backup.sha256) throw Error("A verified backup is required.");
  const actor = await prisma.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
  const originalProjects = await prisma.project.findMany({ orderBy: { id: "asc" }, select: { id: true, projectCode: true, name: true, startDate: true, expectedEndDate: true, status: true } });
  const admins = await prisma.user.findMany({ where: { isSuperAdmin: true }, orderBy: { id: "asc" }, select: { id: true, username: true, email: true, passwordHash: true, sessionVersion: true, isSuperAdmin: true } });
  if (employees.some(e => admins.some(a => a.email && norm(a.email) === norm(e.email)))) throw Error("A source email conflicts with a protected Super Admin.");
  const oldUsers = await prisma.user.findMany({ where: { isSuperAdmin: false }, select: { id: true } });
  const oldDepartments = await prisma.department.findMany({ select: { id: true, name: true } });
  const oldRoles = await prisma.role.findMany({ select: { id: true, departmentId: true } });
  const credentials = new Map<string, string>();
  for (const e of employees) credentials.set(norm(e.email), await bcrypt.hash(randomBytes(32).toString("base64url"), 10));
  const deleted: Record<string, number> = {};
  const nulled: Record<string, number> = {};
  let report: object = {};
  class RollbackPreview extends Error {}
  try {
    await prisma.$transaction(async tx => {
      // Discover actual FK dependencies, but refuse deletion of any unapproved table.
      // Required references are removed recursively; optional references are cleared.
      // FK enforcement stays enabled throughout the transaction.
      const relations = await tx.$queryRaw<{ child: string; columnName: string; parent: string; nullable: string }[]>`
        SELECT k.TABLE_NAME AS child, k.COLUMN_NAME AS columnName, k.REFERENCED_TABLE_NAME AS parent, c.IS_NULLABLE AS nullable
        FROM information_schema.KEY_COLUMN_USAGE k
        JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA=k.TABLE_SCHEMA AND c.TABLE_NAME=k.TABLE_NAME AND c.COLUMN_NAME=k.COLUMN_NAME
        WHERE k.CONSTRAINT_SCHEMA=DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL`;
      async function remove(table: string, ids: number[]) {
        if (!ids.length) return;
        if (!allowedDeletes.has(table)) throw Error(`Refusing to remove ${table}.`);
        if (table === "User" && ids.some(id => admins.some(a => a.id === id))) throw Error("Super Admin is protected.");
        const placeholders = ids.map(() => "?").join(",");
        for (const fk of relations.filter(r => r.parent === table && r.nullable === "NO")) {
          const rows = await tx.$queryRawUnsafe<{ id: number }[]>(`SELECT id FROM ${quote(fk.child)} WHERE ${quote(fk.columnName)} IN (${placeholders})`, ...ids);
          await remove(fk.child, rows.map(r => r.id));
        }
        for (const fk of relations.filter(r => r.parent === table && r.nullable === "YES")) {
          const count = await tx.$executeRawUnsafe(`UPDATE ${quote(fk.child)} SET ${quote(fk.columnName)}=NULL WHERE ${quote(fk.columnName)} IN (${placeholders})`, ...ids);
          const key = `${fk.child}.${fk.columnName}`;
          nulled[key] = (nulled[key] ?? 0) + count;
        }
        const count = await tx.$executeRawUnsafe(`DELETE FROM ${quote(table)} WHERE id IN (${placeholders})`, ...ids);
        deleted[table] = (deleted[table] ?? 0) + count;
      }
      await remove("User", oldUsers.map(u => u.id));
      await remove("Department", oldDepartments.map(d => d.id));
      const departments = new Map<string, number>();
      for (const name of [...new Set(employees.map(e => e.department))].sort()) {
        const d = await tx.department.create({ data: { name, active: true } });
        departments.set(name, d.id);
      }
      // Keep previously configured staff-role definitions, rebinding only exact department names.
      for (const role of oldRoles) {
        const oldDepartment = oldDepartments.find(d => d.id === role.departmentId);
        const newDepartment = oldDepartment ? departments.get(oldDepartment.name) : undefined;
        if (newDepartment) await tx.role.update({ where: { id: role.id }, data: { departmentId: newDepartment } });
      }
      const roles = new Map<string, number>();
      for (const name of [...new Set(employees.map(e => e.jobTitle))].sort()) {
        const members = employees.filter(e => e.jobTitle === name);
        const roleDepartments = new Set(members.map(e => e.department));
        const role = await tx.role.upsert({ where: { name }, create: { name, departmentId: roleDepartments.size === 1 ? departments.get(members[0].department) : null }, update: { departmentId: roleDepartments.size === 1 ? departments.get(members[0].department) : null } });
        roles.set(name, role.id);
      }
      const imported = new Map<string, number>();
      for (const e of employees) {
        const username = e.email.toLowerCase();
        if (admins.some(a => norm(a.username) === norm(username))) throw Error("Username conflicts with a protected account.");
        const u = await tx.user.create({ data: {
          fullName: e.fullName, username, email: e.email.toLowerCase(), passwordHash: credentials.get(norm(e.email))!,
          roleId: roles.get(e.jobTitle), jobTitle: e.jobTitle, departmentId: departments.get(e.department),
          isSuperAdmin: false, isAdmin: false, adminRoleId: null,
        } });
        imported.set(norm(e.fullName), u.id);
      }
      let reportingLinks = 0;
      for (const e of employees) {
        const managerId = e.reportsTo ? imported.get(norm(e.reportsTo)) : undefined;
        if (managerId) { await tx.user.update({ where: { id: imported.get(norm(e.fullName))! }, data: { reportsToId: managerId } }); reportingLinks++; }
      }
      const projectsAfter = await tx.project.findMany({ orderBy: { id: "asc" }, select: { id: true, projectCode: true, name: true, startDate: true, expectedEndDate: true, status: true } });
      const adminsAfter = await tx.user.findMany({ where: { isSuperAdmin: true }, orderBy: { id: "asc" }, select: { id: true, username: true, email: true, passwordHash: true, sessionVersion: true, isSuperAdmin: true } });
      if (JSON.stringify(originalProjects) !== JSON.stringify(projectsAfter) || JSON.stringify(admins) !== JSON.stringify(adminsAfter)) throw Error("Protected projects or Super Admin changed.");
      if (await tx.user.count({ where: { isSuperAdmin: false } }) !== employees.length || await tx.department.count() !== departments.size || await tx.user.count({ where: { isSuperAdmin: false, OR: [{ departmentId: null }, { roleId: null }, { isAdmin: true }, { adminRoleId: { not: null } }] } })) throw Error("Import verification failed.");
      report = { database, applied: apply, sourceEntries: 164, importedResources: employees.length, importedDepartments: departments.size, sourceRoles: roles.size, reportingLinks, duplicateEntries: duplicates, unresolvedManagers: unresolved, preservedProjects: projectsAfter.length, deleted, nulled, sourceSha256: createHash("sha256").update(raw).digest("hex"), backup: backup.path };
      await tx.auditLog.create({ data: { category: "ADMIN", actorId: actor.id, action: "LOCAL_WEBHR_DIRECTORY_REPLACED", details: JSON.stringify(report) } });
      if (!apply) throw new RollbackPreview();
    }, { timeout: 120000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) { if (!(error instanceof RollbackPreview)) throw error; }
  writeFileSync(`.xone/webhr-import-${database}-${apply ? "applied" : "preview"}.json`, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ database, applied: apply, resources: employees.length, departments: new Set(employees.map(e => e.department)).size, duplicateEntries: duplicates.length, unresolvedReportingLinks: unresolved.length, projectsPreserved: originalProjects.length }));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
