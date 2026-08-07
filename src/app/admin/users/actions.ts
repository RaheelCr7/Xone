"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { hasActiveDirectReports, isSelfOrDescendant } from "@/lib/hierarchy";
import { notify } from "@/lib/email";
import { logAudit } from "@/lib/auditLog";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(message: string): never {
  redirect(`/admin/users?error=${encodeURIComponent(message)}`);
}

export async function createUserAction(formData: FormData) {
  const admin = await requireAdmin();

  const fullName = String(formData.get("fullName") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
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

  let newUserId: number;
  try {
    const created = await prisma.user.create({
      data: {
        fullName,
        username,
        email,
        passwordHash,
        roleId: role.id,
        designationId,
        reportsToId: role.isTopOfHierarchy ? null : reportsToId,
        isAdmin: false,
      },
    });
    newUserId = created.id;
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("That username or email is already taken.");
    }
    throw error;
  }

  await notify("USER_CREATED", {
    userId: newUserId,
    to: email,
    subject: "Welcome to KPI Scorecard",
    text: `Hi ${fullName},\n\nAn account has been created for you in KPI Scorecard. Your username is "${username}" — ask your admin for your password.\n\nLog in at your organization's KPI Scorecard URL to get started.`,
    link: "/me",
  });

  await logAudit({
    actorId: admin.id,
    action: "USER_CREATED",
    targetUserId: newUserId,
    details: `Created ${fullName} (${username}), role "${role.name}".`,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function updateUserAction(formData: FormData) {
  const admin = await requireAdmin();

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

  await logAudit({
    actorId: admin.id,
    action: "USER_UPDATED",
    targetUserId: userId,
    details: `Set role "${role.name}", designation, and manager for ${target.fullName}.`,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

/** For roleless Super Admin accounts: the only thing editable is admin access. */
export async function updateSuperAdminAction(formData: FormData) {
  const admin = await requireAdmin();

  const userId = Number(formData.get("userId"));
  const isAdminFlag = formData.get("isAdmin") === "on";

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if (target.roleId !== null) fail("This user has a role — use the role editor instead.");

  await prisma.user.update({ where: { id: userId }, data: { isAdmin: isAdminFlag } });

  await logAudit({
    actorId: admin.id,
    action: "USER_ADMIN_FLAG_CHANGED",
    targetUserId: userId,
    details: `Set admin access to ${isAdminFlag ? "on" : "off"} for ${target.fullName}.`,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function updateUserProfileAction(formData: FormData) {
  const admin = await requireAdmin();

  const userId = Number(formData.get("userId"));
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");

  const emailRaw = String(formData.get("email") ?? "").trim();
  const phoneNumber = String(formData.get("phoneNumber") ?? "").trim();
  const removeImage = formData.get("removeImage") === "on";
  const image = formData.get("image");

  const email = emailRaw || null;
  if (email && !EMAIL_PATTERN.test(email)) {
    fail("Enter a valid email address.");
  }

  const data: {
    email: string | null;
    phoneNumber: string | null;
    profileImage?: Uint8Array<ArrayBuffer> | null;
    profileImageMimeType?: string | null;
  } = { email, phoneNumber: phoneNumber || null };

  if (image instanceof File && image.size > 0) {
    if (!ALLOWED_IMAGE_TYPES.has(image.type)) {
      fail("Images must be JPEG, PNG, GIF, or WebP.");
    }
    if (image.size > MAX_IMAGE_BYTES) {
      fail("Image is too large — 5MB max.");
    }
    data.profileImage = new Uint8Array(await image.arrayBuffer());
    data.profileImageMimeType = image.type;
  } else if (removeImage) {
    data.profileImage = null;
    data.profileImageMimeType = null;
  }

  try {
    await prisma.user.update({ where: { id: userId }, data });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("That email address is already in use.");
    }
    throw error;
  }

  await notify("PROFILE_UPDATED", {
    userId,
    to: email,
    subject: "Your profile was updated",
    text: `Hi ${target.fullName},\n\nYour contact details in KPI Scorecard were just updated by an admin. If you weren't expecting this, contact your admin.`,
    link: "/profile",
  });

  await logAudit({
    actorId: admin.id,
    action: "PROFILE_UPDATED",
    targetUserId: userId,
    details: `Updated contact details for ${target.fullName}.`,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users?profileUpdated=1");
}

export async function resetPasswordAction(formData: FormData) {
  const admin = await requireAdmin();

  const userId = Number(formData.get("userId"));
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");

  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (password !== confirmPassword) fail("Passwords do not match.");

  const passwordHash = await hashPassword(password);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });

  await notify("PASSWORD_RESET", {
    userId,
    to: target.email,
    subject: "Your password was reset",
    text: `Hi ${target.fullName},\n\nYour KPI Scorecard password was just reset by an admin. If you weren't expecting this, contact your admin.`,
  });

  await logAudit({
    actorId: admin.id,
    action: "PASSWORD_RESET",
    targetUserId: userId,
    details: `Reset password for ${target.fullName}.`,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users?passwordReset=1");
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

  await logAudit({
    actorId: admin.id,
    action: "USER_DEACTIVATED",
    targetUserId: userId,
    details: `Removed ${target.fullName} (${target.username}).`,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function reactivateUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = Number(formData.get("userId"));

  const target = await prisma.user.findUnique({ where: { id: userId } });

  await prisma.user.update({ where: { id: userId }, data: { isActive: true } });

  await logAudit({
    actorId: admin.id,
    action: "USER_REACTIVATED",
    targetUserId: userId,
    details: target ? `Reactivated ${target.fullName} (${target.username}).` : undefined,
  });

  revalidatePath("/admin/users");
  redirect("/admin/users");
}
