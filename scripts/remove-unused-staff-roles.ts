/** Remove unreferenced staff roles from the local database; dry-run unless --apply is supplied. */
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("This script only supports the local xone_local database.");
const db = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
async function main() {
   const roles = await db.role.findMany({
      where: { users: { none: {} }, kpis: { none: {} }, kpiTemplates: { none: {} }, resourceRequests: { none: {} } },
      orderBy: { id: "asc" },
   });
   const historical = await db.weeklyScore.findMany({ where: { staffRoleIdAtTime: { in: roles.map(role => role.id) } }, select: { staffRoleIdAtTime: true }, distinct: ["staffRoleIdAtTime"] });
   const referenced = new Set(historical.map(review => review.staffRoleIdAtTime));
   const unused = roles.filter(role => !referenced.has(role.id));
   console.log(JSON.stringify({ count: unused.length, roles: unused.map(({ id, name }) => ({ id, name })) }, null, 2));
   if (!process.argv.includes("--apply") || !unused.length) return;
   const backup = `/tmp/xone-unused-staff-roles-${Date.now()}.json`;
   await writeFile(backup, JSON.stringify(unused, null, 2), { mode: 0o600 });
   await db.$transaction(async tx => {
      const actor = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
      for (const role of unused) {
         const reviews = await tx.weeklyScore.count({ where: { staffRoleIdAtTime: role.id } });
         if (reviews) throw new Error(`Role ${role.id} has review history; aborting.`);
         const deleted = await tx.role.deleteMany({ where: { id: role.id, updatedAt: role.updatedAt, users: { none: {} }, kpis: { none: {} }, kpiTemplates: { none: {} }, resourceRequests: { none: {} } } });
         if (deleted.count !== 1) throw new Error(`Role ${role.id} changed or acquired references; aborting.`);
         await tx.auditLog.create({ data: { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_DELETED", details: JSON.stringify({ id: role.id, name: role.name, reason: "Unused legacy staff role" }) } });
      }
   }, { isolationLevel: "Serializable" });
   console.log(`Deleted ${unused.length} unused staff roles. Backup: ${backup}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
