/**
 * Moves isTopOfHierarchy from "Head of Delivery" to "CDO", and sets every Management-department
 * person's reportsToId to the CDO (the CDO itself keeps reportsToId null). Pure data change, no
 * schema change — isTopOfHierarchy is read live everywhere (F2 scoring ownership, leave fallback),
 * so nothing else needs to change.
 *   npx tsx --env-file=.env --conditions react-server scripts/import/reassign-top-of-hierarchy.ts
 */
import { prisma } from "../../src/lib/prisma";

const url = process.env.DATABASE_URL ?? "";
const isLocal = /^mysql:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\/kpi_scorecard(\?|$)/.test(url);
const ALLOWED_REMOTE_HOST = process.env.XONE_ALLOW_REMOTE_RESET_HOST ?? "";
const isAllowedRemote = ALLOWED_REMOTE_HOST !== "" && url.includes(`@${ALLOWED_REMOTE_HOST}`) && url.includes("/kpi_scorecard");
if (!isLocal && !isAllowedRemote) throw new Error("Refusing: DATABASE_URL must be the local kpi_scorecard database (or an explicitly allowed remote host).");

async function main() {
  const cdoRole = await prisma.role.findUniqueOrThrow({ where: { name: "Chief Digital Officer" } });
  const hodRole = await prisma.role.findFirst({ where: { name: "Head of Delivery" } });
  const cdoUser = await prisma.user.findFirstOrThrow({ where: { roleId: cdoRole.id } });

  await prisma.role.update({ where: { id: cdoRole.id }, data: { isTopOfHierarchy: true } });
  if (hodRole) await prisma.role.update({ where: { id: hodRole.id }, data: { isTopOfHierarchy: false } });

  // Backfill: a user's own departmentId can be unset even when their Role has one (e.g. a user
  // created directly rather than through the normal admin form, which always fills it in).
  const allUsers = await prisma.user.findMany({ where: { departmentId: null }, select: { id: true, roleId: true } });
  for (const person of allUsers) {
    if (!person.roleId) continue;
    const role = await prisma.role.findUnique({ where: { id: person.roleId }, select: { departmentId: true } });
    if (role?.departmentId) await prisma.user.update({ where: { id: person.id }, data: { departmentId: role.departmentId } });
  }

  const mgmtDept = await prisma.department.findUniqueOrThrow({ where: { name: "Management" } });
  const mgmtUsers = await prisma.user.findMany({ where: { departmentId: mgmtDept.id }, select: { id: true, fullName: true } });

  let updated = 0;
  for (const person of mgmtUsers) {
    if (person.id === cdoUser.id) {
      await prisma.user.update({ where: { id: person.id }, data: { reportsToId: null } });
      continue;
    }
    await prisma.user.update({ where: { id: person.id }, data: { reportsToId: cdoUser.id } });
    updated++;
  }

  const topCount = await prisma.user.count({ where: { isActive: true, role: { isTopOfHierarchy: true } } });
  console.log(`CDO (${cdoUser.fullName}) is now top of hierarchy. ${updated} Management person(s) now report to them. Active top-of-hierarchy users: ${topCount} (must be exactly 1).`);
}

main().finally(() => prisma.$disconnect());
