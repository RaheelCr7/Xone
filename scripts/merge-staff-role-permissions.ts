/** Local migration: preserve unanimous legacy access per staff role; refuse conflicting employee permissions. */
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { CAPABILITY_KEYS, APP_ADMIN_CAPABILITIES } from "../src/lib/capabilities";
const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("Local xone_local database only.");
const db = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
async function main() {
   if (await db.auditLog.findFirst({ where: { action: "STAFF_ROLE_PERMISSIONS_MERGED" }, select: { id: true } })) throw new Error("Staff-role permissions have already been merged; refusing to overwrite configured permissions.");
   const [roles, legacy, users] = await Promise.all([
      db.$queryRaw<Array<{ id: number; name: string }>>`SELECT * FROM Role`, db.adminRole.findMany(),
      db.user.findMany({ select: { id: true, roleId: true, adminRoleId: true, isAdmin: true, isSuperAdmin: true } }),
   ]);
   const plan = roles.map(role => {
      const holders = users.filter(user => user.roleId === role.id && !user.isSuperAdmin);
      const sets = holders.map(user => {
         const old = legacy.find(item => item.id === user.adminRoleId);
         const permissions = Object.fromEntries(CAPABILITY_KEYS.map(key => [key, !!old?.[key]])) as Record<typeof CAPABILITY_KEYS[number], boolean>;
         permissions.canManageStaffRoles ||= permissions.canManageAdminRoles;
         permissions.canManageAdminRoles = permissions.canManageStaffRoles;
         return permissions;
      });
      if (new Set(sets.map(set => JSON.stringify(set))).size > 1) throw new Error(`Conflicting access within staff role "${role.name}". Split this role before merging to avoid widening permissions.`);
      return { ...role, permissions: sets[0] ?? Object.fromEntries(CAPABILITY_KEYS.map(key => [key, false])) as Record<typeof CAPABILITY_KEYS[number], boolean> };
   });
   const backup = `/tmp/xone-staff-role-merge-${Date.now()}.json`;
   await writeFile(backup, JSON.stringify({ roles, legacy, users }, null, 2), { mode: 0o600 });
   console.log(JSON.stringify({ roles: plan.length, linkedEmployees: users.filter(user => user.adminRoleId).length, conflicts: 0, backup }));
   if (!process.argv.includes("--apply")) return;
   await db.$transaction(async tx => {
      const actor = users.find(user => user.isSuperAdmin);
      if (!actor) throw new Error("A Super Admin is required.");
      for (const role of plan) await tx.role.update({ where: { id: role.id }, data: { ...role.permissions, departmentId: null } });
      for (const user of users) {
         const role = plan.find(role => role.id === user.roleId);
         await tx.user.update({ where: { id: user.id }, data: { adminRoleId: null, isAdmin: user.isSuperAdmin || APP_ADMIN_CAPABILITIES.some(key => role?.permissions[key]) } });
      }
      await tx.auditLog.create({ data: { actorId: actor.id, category: "ADMIN", action: "STAFF_ROLE_PERMISSIONS_MERGED", details: `Merged ${plan.length} staff roles. Cleared legacy assignments; departments and staff titles preserved.` } });
   }, { isolationLevel: "Serializable", timeout: 30000 });
   console.log("Staff-role permissions merged.");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
