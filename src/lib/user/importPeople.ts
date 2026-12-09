import "server-only";
import { canAssignStaffRole } from "@/lib/staffRoleAccess";
import { CAPABILITY_KEYS } from "@/lib/capabilities";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { generateTempPassword, suggestUsername, toImportRows, type ImportResult } from "@/lib/userImport";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ImportPeopleRow = ReturnType<typeof toImportRows>[number];

export interface ImportDefaults {
  roleId: number | null;
  departmentId: number | null;
  reportsToId: number | null;
}

/**
 * Creates one account per row, independently: a bad row is reported and skipped, the rest go through. Levels,
 * departments and managers are matched by name (or username/email for managers); blanks fall back to the defaults.
 * Temporary passwords are returned once and never stored in clear.
 */
export async function importPeople(adminId: number, rows: ImportPeopleRow[], defaults: ImportDefaults): Promise<ImportResult> {
  const result: ImportResult = { created: [], errors: [] };

  const [roles, departments, users] = await Promise.all([
    prisma.role.findMany(),
    prisma.department.findMany(),
    prisma.user.findMany({ select: { id: true, fullName: true, username: true, email: true, isActive: true } }),
  ]);
  const roleByName = new Map(roles.map((r) => [r.name.toLowerCase(), r]));
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const departmentByName = new Map(departments.map((d) => [d.name.toLowerCase(), d]));
  const takenUsernames = new Set(users.map((u) => u.username.toLowerCase()));
  const takenEmails = new Set(users.flatMap((u) => (u.email ? [u.email.toLowerCase()] : [])));
  const managers = new Map<string, { id: number; isActive: boolean }>();
  for (const u of users) {
    managers.set(u.username.toLowerCase(), u);
    managers.set(u.fullName.toLowerCase(), u);
    if (u.email) managers.set(u.email.toLowerCase(), u);
  }
  const managerById = new Map(users.map((u) => [u.id, u]));

  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    const problem = (message: string) => result.errors.push({ row: line, message: `${row.fullName || "(no name)"}: ${message}` });

    if (!row.fullName) { problem("name is missing."); continue; }
    const email = row.email.toLowerCase() || null;
    if (email && !EMAIL_PATTERN.test(email)) { problem("email isn't valid."); continue; }
    if (email && takenEmails.has(email)) { problem("that email already belongs to someone."); continue; }

    const role = row.level ? roleByName.get(row.level.toLowerCase()) : defaults.roleId ? roleById.get(defaults.roleId) : undefined;
    if (!role) { problem(row.level ? `unknown level "${row.level}".` : "no level given and no default chosen."); continue; }

    if (CAPABILITY_KEYS.some(key => role[key])) {
      const actor = await prisma.user.findUnique({ where: { id: adminId }, include: { role: true } });
      if (!actor || !canAssignStaffRole(actor, role)) { problem("permission to manage employee roles is required to assign this role."); continue; }
    }

    let departmentId: number | null = role.departmentId;
    if (departmentId === null) {
      if (row.department) {
        const department = departmentByName.get(row.department.toLowerCase());
        if (!department) { problem(`unknown department "${row.department}".`); continue; }
        departmentId = department.id;
      } else departmentId = defaults.departmentId;
    }

    if (!departmentId || !departments.some((department) => department.id === departmentId && department.active)) {
      problem("an active department is required for every resource."); continue;
    }
    let reportsToId: number | null = null;
    if (!role.isTopOfHierarchy) {
      const manager = row.reportsTo ? managers.get(row.reportsTo.toLowerCase()) : defaults.reportsToId ? managerById.get(defaults.reportsToId) : undefined;
      if (!manager || !manager.isActive) { problem(row.reportsTo ? `couldn't find an active manager "${row.reportsTo}".` : "no manager given and no default chosen."); continue; }
      reportsToId = manager.id;
    }

    const username = row.username ? row.username.toLowerCase() : suggestUsername(row.fullName, takenUsernames);
    if (takenUsernames.has(username)) { problem(`username "${username}" is already taken.`); continue; }

    const password = generateTempPassword();
    const passwordHash = await hashPassword(password);
    try {
      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { fullName: row.fullName, username, email, passwordHash, roleId: role.id, departmentId, jobTitle: row.jobTitle || null, reportsToId, isAdmin: false },
        });
        await writeOperationalAudit(tx, {
          category: "ADMIN", actorId: adminId, action: "USER_CREATED", targetUserId: user.id,
          details: `Imported ${row.fullName} (${username}), level "${role.name}".`,
        });
        return user;
      });
      takenUsernames.add(username);
      if (email) takenEmails.add(email);
      const entry = { id: created.id, isActive: true, fullName: row.fullName, username, email };
      managers.set(username, entry);
      managers.set(row.fullName.toLowerCase(), entry);
      managerById.set(created.id, entry);
      result.created.push({ row: line, fullName: row.fullName, username, password });
    } catch (error: unknown) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") problem("username or email is already taken.");
      else throw error;
    }
  }

  return result;
}
