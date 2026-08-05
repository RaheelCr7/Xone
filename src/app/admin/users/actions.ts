"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { hasActiveDirectReports, isSelfOrDescendant } from "@/lib/hierarchy";

const EDITABLE_ROLES = ["DEV_MANAGER", "TEAM_LEAD", "DEVELOPER"] as const;
type EditableRole = (typeof EDITABLE_ROLES)[number];

function isEditableRole(value: string): value is EditableRole {
  return (EDITABLE_ROLES as readonly string[]).includes(value);
}

function fail(message: string): never {
  redirect(`/admin/users?error=${encodeURIComponent(message)}`);
}

export async function createUserAction(formData: FormData) {
  await requireAdmin();

  const fullName = String(formData.get("fullName") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "");
  const designationId = Number(formData.get("designationId"));
  const reportsToId = Number(formData.get("reportsToId"));

  if (!fullName || !username || !password) fail("All fields are required.");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (!isEditableRole(role)) fail("Invalid role.");
  if (!designationId) fail("Choose a designation.");
  if (!reportsToId) fail("Choose a manager.");

  const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
  if (!manager || !manager.isActive) fail("Selected manager is not valid.");

  const passwordHash = await hashPassword(password);

  try {
    await prisma.user.create({
      data: {
        fullName,
        username,
        passwordHash,
        role,
        designationId,
        reportsToId,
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
  const admin = await requireAdmin();

  const userId = Number(formData.get("userId"));
  const role = String(formData.get("role") ?? "");
  const designationId = Number(formData.get("designationId"));
  const reportsToId = Number(formData.get("reportsToId"));
  const isAdminFlag = formData.get("isAdmin") === "on";

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if (target.role === "DELIVERY_HEAD") fail("Delivery Head's role and reporting line can't be changed.");

  if (!isEditableRole(role)) fail("Invalid role.");
  if (!designationId) fail("Choose a designation.");
  if (!reportsToId) fail("Choose a manager.");
  if (reportsToId === userId) fail("A user can't report to themselves.");

  const wouldCycle = await isSelfOrDescendant(userId, reportsToId);
  if (wouldCycle) fail("Can't set a manager who reports (directly or indirectly) to this person.");

  const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
  if (!manager || !manager.isActive) fail("Selected manager is not valid.");

  await prisma.user.update({
    where: { id: userId },
    data: {
      role,
      designationId,
      reportsToId,
      // Delivery Head always stays admin; this branch never touches them.
      // The acting admin can still grant/revoke isAdmin on anyone else,
      // including themselves losing it — that's an accepted tradeoff of
      // keeping the control generic rather than special-casing "self".
      isAdmin: isAdminFlag,
    },
  });

  void admin;
  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function deactivateUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = Number(formData.get("userId"));

  if (userId === admin.id) fail("You can't remove your own account.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if (target.role === "DELIVERY_HEAD") fail("Delivery Head can't be removed.");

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
