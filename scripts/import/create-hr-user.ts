/**
 * Creates the "Human Resource" admin role (View resources + View all resources only) and the `hr` user.
 * Safe to re-run: it reuses an existing role/user and never overwrites an existing user's password.
 * The password is read from HR_PASSWORD (you choose it) and is never stored anywhere but as a bcrypt hash.
 *   set -a && source .env.prod-migrate && set +a && HR_PASSWORD='choose-a-password' \
 *     npx tsx --conditions react-server scripts/import/create-hr-user.ts
 */
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";

const password = process.env.HR_PASSWORD ?? "";
if (password.length < 10) throw new Error("Set HR_PASSWORD to a password of at least 10 characters.");

async function main() {
  const host = (process.env.DATABASE_URL ?? "").split("@")[1]?.split("/")[0] ?? "unknown";
  console.log(`Target database host: ${host}`);

  const role = await prisma.adminRole.upsert({
    where: { name: "Human Resource" },
    update: {},
    create: { name: "Human Resource", canViewResources: true, canViewAllResources: true },
  });

  const existing = await prisma.user.findUnique({ where: { username: "hr" }, select: { id: true } });
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { adminRoleId: role.id, isActive: true } });
    console.log(`User "hr" already existed (id ${existing.id}); linked to the Human Resource role. Password left unchanged.`);
    return;
  }

  const user = await prisma.user.create({
    data: {
      username: "hr",
      fullName: "Human Resource",
      passwordHash: await bcrypt.hash(password, 12),
      isAdmin: false,
      isActive: true,
      adminRoleId: role.id,
    },
  });
  console.log(`Created Human Resource role (id ${role.id}) and user "hr" (id ${user.id}).`);
}

main().finally(() => prisma.$disconnect());
