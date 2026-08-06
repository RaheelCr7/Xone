"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { hasActiveDirectReports, isSelfOrDescendant } from "@/lib/hierarchy";

function fail(message: string): never {
  redirect(`/admin/users?error=${encodeURIComponent(message)}`);
}

export async function createUserAction(formData: FormData) {
  await requireAdmin();

  const fullName = String(formData.get("fullName") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const roleId = Number(formData.get("roleId"));
  const designationId = Number(formData.get("designationId"));
  const reportsToIdRaw = formData.get("reportsToId");
  const reportsToId = reportsToIdRaw ? Number(reportsToIdRaw) : null;

  if (!fullName || !username || !password) fail("All fields are required.");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (!designationId) fail("Choose a designation.");

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) fail("Invalid role.");

  if (role.isTopOfHierarchy) {
    if (reportsToId) fail("A top-of-hierarchy role can't have a manager.");
  } else {
    if (!reportsToId) fail("Choose a manager.");
    const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
    if (!manager || !manager.isActive) fail("Selected manager is not valid.");
  }

  const passwordHash = await hashPassword(password);

  try {
    await prisma.user.create({
      data: {
        fullName,
        username,
        passwordHash,
        roleId: role.id,
        designationId,
        reportsToId: role.isTopOfHierarchy ? null : reportsToId,
        isAdmin: false,
      },
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("That username is already taken.");
    }
    throw error;
  }

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function updateUserAction(formData: FormData) {
  await requireAdmin();

  const userId = Number(formData.get("userId"));
  const roleId = Number(formData.get("roleId"));
  const designationId = Number(formData.get("designationId"));
  const reportsToIdRaw = formData.get("reportsToId");
  const reportsToId = reportsToIdRaw ? Number(reportsToIdRaw) : null;
  const isAdminFlag = formData.get("isAdmin") === "on";

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) fail("Invalid role.");
  if (!designationId) fail("Choose a designation.");

  if (role.isTopOfHierarchy) {
    if (reportsToId) fail("A top-of-hierarchy role can't have a manager.");
  } else {
    if (!reportsToId) fail("Choose a manager.");
    if (reportsToId === userId) fail("A user can't report to themselves.");

    const wouldCycle = await isSelfOrDescendant(userId, reportsToId);
    if (wouldCycle) fail("Can't set a manager who reports (directly or indirectly) to this person.");

    const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
    if (!manager || !manager.isActive) fail("Selected manager is not valid.");
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      roleId: role.id,
      designationId,
      reportsToId: role.isTopOfHierarchy ? null : reportsToId,
      isAdmin: isAdminFlag,
    },
  });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

/** For roleless Super Admin accounts: the only thing editable is admin access. */
export async function updateSuperAdminAction(formData: FormData) {
  await requireAdmin();

  const userId = Number(formData.get("userId"));
  const isAdminFlag = formData.get("isAdmin") === "on";

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if (target.roleId !== null) fail("This user has a role — use the role editor instead.");

  await prisma.user.update({ where: { id: userId }, data: { isAdmin: isAdminFlag } });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function deactivateUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = Number(formData.get("userId"));

  if (userId === admin.id) fail("You can't remove your own account.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");

  if (await hasActiveDirectReports(userId)) {
    fail("Reassign this person's direct reports to another manager before removing them.");
  }

  await prisma.user.update({ where: { id: userId }, data: { isActive: false } });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function reactivateUserAction(formData: FormData) {
  await requireAdmin();
  const userId = Number(formData.get("userId"));

  await prisma.user.update({ where: { id: userId }, data: { isActive: true } });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}
