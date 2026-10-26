/**
 * Makes one user a Super Admin (creates the account if it does not exist) and sets the password you provide.
 *   set -a && source .env.prod-migrate && set +a && SUPER_USERNAME=raheel SUPER_PASSWORD='your-password' \
 *     npx tsx --conditions react-server scripts/ops/make-super-admin.ts
 * Only this one user is touched. Nobody else's data changes.
 */
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";

const username = (process.env.SUPER_USERNAME ?? "raheel").trim();
const password = process.env.SUPER_PASSWORD ?? "";
if (password.length < 10) throw new Error("Set SUPER_PASSWORD to a password of at least 10 characters.");

async function main() {
  const host = (process.env.DATABASE_URL ?? "").split("@")[1]?.split("/")[0] ?? "unknown";
  console.log(`Target database host: ${host}`);
  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { isSuperAdmin: true, isActive: true, passwordHash } });
    console.log(`Updated "${username}" (id ${existing.id}): now Super Admin, active, password set.`);
    return;
  }
  const user = await prisma.user.create({
    data: { username, fullName: username.charAt(0).toUpperCase() + username.slice(1), passwordHash, isSuperAdmin: true, isActive: true },
  });
  console.log(`Created Super Admin "${username}" (id ${user.id}).`);
}

main().finally(() => prisma.$disconnect());
