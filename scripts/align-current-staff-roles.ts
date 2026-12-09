/** Align local staff-role metadata to current employee titles, without changing employees or permissions. */
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { planStaffRoleAlignment } from "../src/lib/staffRoleCatalogue";
const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("This script only supports the local xone_local database.");
const db = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
async function main() {
   const [roles, employees] = await Promise.all([db.role.findMany(), db.user.findMany({ where: { isActive: true, isSuspended: false }, select: { roleId: true, departmentId: true } })]);
   const plan = planStaffRoleAlignment(roles, employees);
   console.log(JSON.stringify({ changes: plan.length, plan }, null, 2));
   if (!process.argv.includes("--apply") || !plan.length) return;
   await writeFile(`/tmp/xone-staff-role-backup-${Date.now()}.json`, JSON.stringify(roles, null, 2), { mode: 0o600 });
   await db.$transaction(async tx => {
      const actor = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
      for (const change of plan) {
         const guarded = await tx.role.updateMany({ where: { id: change.id, ...change.before }, data: change.after });
         if (guarded.count !== 1) throw new Error(`Role ${change.id} changed during alignment; retry.`);
         await tx.auditLog.create({ data: { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_CATALOGUE_ALIGNED", details: JSON.stringify(change) } });
      }
   }, { isolationLevel: "Serializable" });
   console.log(`Aligned ${plan.length} staff roles.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
