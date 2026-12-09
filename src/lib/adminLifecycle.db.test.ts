import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

const actor = { value: null as unknown as UserWithRole };
vi.mock("@/lib/auth", () => ({
   requireCapability: vi.fn(async (capability: string) => {
      const user = actor.value as unknown as { superAdmin?: boolean; caps?: string[] };
      if (user.superAdmin !== true && !user.caps?.includes(capability)) throw new Error(`REDIRECT:/home (missing ${capability})`);
      return actor.value;
   }),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
   hashPassword: vi.fn(async (password: string) => `hash:${password}`),
   hasCapability: vi.fn(() => false),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

import { resetPasswordAction, suspendUserAction, deactivateUserAction, updateSuperAdminAccessAction, updateUserAdminRoleAction } from "@/app/admin/users/actions";

const form = (values: Record<string, string | number>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, String(value)); return data; };
const redirectsTo = async (run: () => Promise<unknown>) => { try { await run(); } catch (error) { return (error as Error).message; } return "NO-REDIRECT"; };
const as = (id: number, extra: object = {}) => ({ id, ...extra }) as unknown as UserWithRole;

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

let root: number, other: number, delegate: number, staff: number, staffAdmin: number;

beforeEach(async () => {
   await resetDatabase();
   const role = (await prisma.role.create({ data: { name: "Dev" } })).id;
   const user = (username: string, extra: object = {}) => prisma.user.create({ data: { username, fullName: username, passwordHash: "old", email: `${username}@x.test`, ...extra } }).then((row) => row.id);
   root = await user("root", { isSuperAdmin: true, isAdmin: true });
   other = await user("root2", { isSuperAdmin: true, isAdmin: true });
   delegate = await user("delegate", { roleId: role, isAdmin: true });
   staff = await user("staff", { roleId: role });
   staffAdmin = await user("staffadmin", { roleId: role, isAdmin: true });
});

describe("F4 regression: root lifecycle and delegated administration", () => {
   it("a delegated admin cannot reset, suspend or remove a Super Admin", async () => {
      actor.value = as(delegate, { caps: ["canResetPasswords", "canSuspendUsers", "canManageUsers"] });
      expect(await redirectsTo(() => resetPasswordAction(form({ userId: root, password: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" })))).toContain("Super%20Admin%20credentials");
      expect(await redirectsTo(() => suspendUserAction(form({ userId: root })))).toContain("Only%20a%20Super%20Admin");
      expect(await redirectsTo(() => deactivateUserAction(form({ userId: root })))).toContain("Only%20a%20Super%20Admin");
      const row = await prisma.user.findUniqueOrThrow({ where: { id: root } });
      expect(row).toMatchObject({ passwordHash: "old", isSuspended: false, isActive: true, sessionVersion: 0 });
   });

   it("a delegated admin cannot reset another administrator, but can reset an ordinary user", async () => {
      actor.value = as(delegate, { caps: ["canResetPasswords"] });
      expect(await redirectsTo(() => resetPasswordAction(form({ userId: staffAdmin, password: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" })))).toContain("higher-privilege");
      expect(await redirectsTo(() => resetPasswordAction(form({ userId: staff, password: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" })))).toContain("passwordReset=1");
      expect((await prisma.user.findUniqueOrThrow({ where: { id: staffAdmin } })).passwordHash).toBe("old");
   });

   it("a password reset invalidates existing sessions and is audited in the same transaction; weak or mismatched passwords change nothing", async () => {
      actor.value = as(root, { superAdmin: true });
      expect(await redirectsTo(() => resetPasswordAction(form({ userId: staff, password: "short", confirmPassword: "short" })))).toContain("at%20least%208");
      expect(await redirectsTo(() => resetPasswordAction(form({ userId: staff, password: "NewPassw0rd!", confirmPassword: "Different1!" })))).toContain("do%20not%20match");
      expect((await prisma.user.findUniqueOrThrow({ where: { id: staff } })).sessionVersion).toBe(0);
      expect(await redirectsTo(() => resetPasswordAction(form({ userId: staff, password: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" })))).toContain("passwordReset=1");
      const row = await prisma.user.findUniqueOrThrow({ where: { id: staff } });
      expect(row.sessionVersion).toBe(1);
      expect(row.passwordHash).toBe("hash:NewPassw0rd!");
      const audit = await prisma.auditLog.findMany({ where: { action: "PASSWORD_RESET" } });
      expect(audit).toHaveLength(1);
      expect(audit[0].details).not.toContain("NewPassw0rd");
   });

   it("only a Super Admin can grant or revoke root, and never one's own last root access", async () => {
      actor.value = as(delegate, { caps: ["canManageAdminRoles"] });
      expect(await redirectsTo(() => updateSuperAdminAccessAction(form({ userId: other, isAdmin: "false" })))).toContain("Only%20a%20Super%20Admin");
      actor.value = as(root, { superAdmin: true });
      expect(await redirectsTo(() => updateSuperAdminAccessAction(form({ userId: root, isAdmin: "false" })))).toContain("cannot%20revoke%20their%20own");
      expect((await prisma.user.findUniqueOrThrow({ where: { id: root } })).isSuperAdmin).toBe(true);
   });

   it("capability enforcement: without the capability the action never reaches the database", async () => {
      actor.value = as(staff, { caps: [] });
      for (const run of [
         () => resetPasswordAction(form({ userId: other, password: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" })),
         () => suspendUserAction(form({ userId: staff })),
         () => updateUserAdminRoleAction(form({ userId: staff, adminRoleId: "" })),
      ]) expect(await redirectsTo(run)).toContain("missing");
      expect(await prisma.auditLog.count()).toBe(0);
   });

   it("retired Admin Role assignment redirects without modifying a Super Admin account", async () => {
      actor.value = as(root, { superAdmin: true });
      const adminRole = await prisma.adminRole.create({ data: { name: "Anything", canManageUsers: true } });
      expect(await redirectsTo(() => updateUserAdminRoleAction(form({ userId: other, adminRoleId: adminRole.id })))).toBe("REDIRECT:/admin/roles");
      expect((await prisma.user.findUniqueOrThrow({ where: { id: other } })).adminRoleId).toBeNull();
   });
});
