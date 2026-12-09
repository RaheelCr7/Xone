/** Configure the requested local department hierarchy without guessing employee promotions. */
import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { PROJECT_DELIVERY_ROLES } from "../src/lib/staffRoleHierarchy";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("Only the local xone_local database is supported.");
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
async function main() {
   const roles = await prisma.$transaction(async (tx) => {
      const department = await tx.department.findUniqueOrThrow({ where: { name: "Project Delivery" } });
      const actor = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
      const result = [];
      for (const [index, name] of PROJECT_DELIVERY_ROLES.entries()) {
         const before = await tx.role.findUnique({ where: { name } });
         if (before && before.departmentId !== null && before.departmentId !== department.id) throw new Error(`${name} already belongs to another department; resolve that role before configuring delivery.`);
         const hierarchyOrder = index + 1;
         const role = await tx.role.upsert({ where: { name },
            create: { name, departmentId: department.id, hierarchyOrder, isTopOfHierarchy: index === 0 },
            update: { departmentId: department.id, hierarchyOrder },
         });
         if (!before || before.hierarchyOrder !== hierarchyOrder || before.departmentId !== department.id) {
            await tx.auditLog.create({ data: { category: "ADMIN", actorId: actor.id, action: "DELIVERY_ROLE_HIERARCHY_CONFIGURED", details: JSON.stringify({ roleId: role.id, name, departmentId: department.id, hierarchyOrder, previousOrder: before?.hierarchyOrder ?? null }) } });
         }
         result.push({ id: role.id, name, hierarchyOrder });
      }
      return result;
   });
   console.log(roles);
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
