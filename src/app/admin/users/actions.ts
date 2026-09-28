"use server";

import { revalidatePath } from "next/cache";
import { parseDiscipline } from "@/lib/discipline";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability, hashPassword, isSuperAdmin } from "@/lib/auth";
import { hasActiveDirectReports, isSelfOrDescendant } from "@/lib/hierarchy";
import { notify } from "@/lib/email";
import { writeOperationalAudit } from "@/lib/auditLog";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(message: string): never {
  redirect(`/admin/users?error=${encodeURIComponent(message)}`);
}

/** Every action accepts an optional hidden `returnTo` field so the same action works from both
 * the list page's quick controls and the per-user detail page's full edit form. */
function returnTo(formData: FormData): string {
  const value = String(formData.get("returnTo") ?? "");
  return value.startsWith("/admin/users") ? value : "/admin/users";
}

function succeed(path: string, query?: string): never {
  redirect(query ? `${path}?${query}` : path);
}

function assertRootTargetAllowed(admin: Parameters<typeof isSuperAdmin>[0], target: { isSuperAdmin: boolean; isAdmin: boolean; roleId: number | null }) {
  if ((target.isSuperAdmin || (target.isAdmin && target.roleId === null)) && !isSuperAdmin(admin)) {
    fail("Only a Super Admin can change a Super Admin account.");
  }
}

export async function createUserAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");

  const fullName = String(formData.get("fullName") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
  const password = String(formData.get("password") ?? "");
  const roleId = Number(formData.get("roleId"));
  const departmentIdRaw = formData.get("departmentId");
  const departmentIdInput = departmentIdRaw ? Number(departmentIdRaw) : null;
  const discipline = parseDiscipline(formData.get("discipline"));
  const jobTitle = String(formData.get("jobTitle") ?? "").trim() || null;
  const reportsToIdRaw = formData.get("reportsToId");
  const reportsToId = reportsToIdRaw ? Number(reportsToIdRaw) : null;

  if (!fullName || !username || !password) fail("All fields are required.");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (!roleId) fail("Choose a staff role.");

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) fail("Invalid staff role.");

  if (role.isTopOfHierarchy) {
    if (reportsToId) fail("A top-of-hierarchy role can't have a manager.");
  } else {
    if (!reportsToId) fail("Choose a manager.");
    const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
    if (!manager || !manager.isActive) fail("Selected manager is not valid.");
  }

  const departmentId = role.departmentId ?? departmentIdInput;
  const passwordHash = await hashPassword(password);

  let newUserId: number;
  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
      data: {
        fullName,
        username,
        email,
        passwordHash,
        roleId: role.id,
        departmentId,
        discipline,
        jobTitle,
        reportsToId: role.isTopOfHierarchy ? null : reportsToId,
        isAdmin: false,
      },
      });
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: admin.id, action: "USER_CREATED", targetUserId: user.id,
        details: `Created ${fullName} (${username}), staff role "${role.name}".`,
      });
      return user;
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
    subject: "Welcome to XOne",
    text: `Hi ${fullName},\n\nAn account has been created for you in XOne. Your username is "${username}" — ask your admin for your password.\n\nLog in at your organization's XOne URL to get started.`,
    link: "/home",
  });

  revalidatePath("/admin/users");
  redirect(`/admin/users/${newUserId}`);
}

export async function updateUserAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");

  const userId = Number(formData.get("userId"));
  const roleId = Number(formData.get("roleId"));
  const departmentIdRaw = formData.get("departmentId");
  const departmentIdInput = departmentIdRaw ? Number(departmentIdRaw) : null;
  const discipline = parseDiscipline(formData.get("discipline"));
  const jobTitle = String(formData.get("jobTitle") ?? "").trim() || null;
  const reportsToIdRaw = formData.get("reportsToId");
  const reportsToId = reportsToIdRaw ? Number(reportsToIdRaw) : null;

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if ((target.isSuperAdmin || (target.isAdmin && target.roleId === null)) && !isSuperAdmin(admin)) fail("Only a Super Admin can change a Super Admin account.");

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) fail("Invalid staff role.");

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

  const departmentId = role.departmentId ?? departmentIdInput;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
      roleId: role.id,
      departmentId,
      discipline,
      jobTitle,
      reportsToId: role.isTopOfHierarchy ? null : reportsToId,
      },
    });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_UPDATED", targetUserId: userId,
      details: `Set staff role "${role.name}", job title, discipline, department, and manager for ${target.fullName}.`,
    });
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}

/**
 * Admin access is intentionally its own action, independent of role/department/manager
 * updates — those carry org-hierarchy validation (e.g. "choose a manager") that has
 * nothing to do with admin permissions and shouldn't be able to block granting them.
 *
 * For roleless Super Admin accounts: toggles unrestricted root access on/off.
 */
export async function updateSuperAdminAccessAction(formData: FormData) {
  const admin = await requireCapability("canManageAdminRoles");
  if (!isSuperAdmin(admin)) fail("Only a Super Admin can grant or revoke Super Admin access.");

  const userId = Number(formData.get("userId"));
  const isAdminFlag = formData.get("isAdmin") === "on";
  if (userId === admin.id && !isAdminFlag) fail("A Super Admin cannot revoke their own last root access.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if (target.roleId !== null) fail("This user has a staff role — use the Admin Role picker instead.");

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isAdmin: isAdminFlag, isSuperAdmin: isAdminFlag } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_ADMIN_FLAG_CHANGED", targetUserId: userId,
      details: `Set Super Admin access to ${isAdminFlag ? "on" : "off"} for ${target.fullName}.`,
    });
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}

/** For staff (roled) users: assign or clear which configurable Admin Role they hold. */
export async function updateUserAdminRoleAction(formData: FormData) {
  const admin = await requireCapability("canManageAdminRoles");

  const userId = Number(formData.get("userId"));
  const adminRoleIdRaw = String(formData.get("adminRoleId") ?? "");
  const adminRoleId = adminRoleIdRaw ? Number(adminRoleIdRaw) : null;

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  if (target.roleId === null) fail("Super Admin accounts don't use Admin Roles.");

  let adminRoleName = "none";
  if (adminRoleId !== null) {
    const adminRole = await prisma.adminRole.findUnique({ where: { id: adminRoleId } });
    if (!adminRole) fail("Invalid Admin Role.");
    adminRoleName = adminRole.name;
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { adminRoleId, isAdmin: adminRoleId !== null },
    });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_ADMIN_ROLE_CHANGED", targetUserId: userId,
      details: `Set Admin Role to "${adminRoleName}" for ${target.fullName}.`,
    });
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}

export async function updateUserProfileAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");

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
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data });
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: admin.id, action: "PROFILE_UPDATED", targetUserId: userId,
        details: `Updated contact details for ${target.fullName}.`,
      });
    });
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
    text: `Hi ${target.fullName},\n\nYour contact details in XOne were just updated by an admin. If you weren't expecting this, contact your admin.`,
    link: "/profile",
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData), "profileUpdated=1");
}

export async function resetPasswordAction(formData: FormData) {
  const admin = await requireCapability("canResetPasswords");

  const userId = Number(formData.get("userId"));
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  const targetIsRoot = target.isSuperAdmin || (target.isAdmin && target.roleId === null);
  if (targetIsRoot && !isSuperAdmin(admin)) fail("Super Admin credentials can only be changed by another Super Admin.");
  if (!isSuperAdmin(admin) && target.isAdmin && target.id !== admin.id) fail("You cannot reset a higher-privilege administrator.");

  if (password.length < 8) fail("Password must be at least 8 characters.");
  if (password !== confirmPassword) fail("Passwords do not match.");

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, sessionVersion: { increment: 1 } } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "PASSWORD_RESET", targetUserId: userId,
      details: `Reset password for ${target.fullName}.`,
    });
  });

  await notify("PASSWORD_RESET", {
    userId,
    to: target.email,
    subject: "Your password was reset",
    text: `Hi ${target.fullName},\n\nYour XOne password was just reset by an admin. If you weren't expecting this, contact your admin.`,
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData), "passwordReset=1");
}

export async function deactivateUserAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");
  const userId = Number(formData.get("userId"));

  if (userId === admin.id) fail("You can't remove your own account.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  assertRootTargetAllowed(admin, target);

  if (await hasActiveDirectReports(userId)) {
    fail("Reassign this person's direct reports to another manager before removing them.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isActive: false } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_DEACTIVATED", targetUserId: userId,
      details: `Removed ${target.fullName} (${target.username}).`,
    });
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}

export async function reactivateUserAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");
  const userId = Number(formData.get("userId"));

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  assertRootTargetAllowed(admin, target);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isActive: true } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_REACTIVATED", targetUserId: userId,
      details: target ? `Reactivated ${target.fullName} (${target.username}).` : undefined,
    });
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}

export async function suspendUserAction(formData: FormData) {
  const admin = await requireCapability("canSuspendUsers");
  const userId = Number(formData.get("userId"));

  if (userId === admin.id) fail("You can't suspend your own account.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  assertRootTargetAllowed(admin, target);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isSuspended: true } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_SUSPENDED", targetUserId: userId,
      details: `Suspended ${target.fullName} (${target.username}).`,
    });
  });

  await notify("ACCOUNT_SUSPENDED", {
    userId,
    to: target.email,
    subject: "Your account has been temporarily suspended",
    text: `Hi ${target.fullName},\n\nYour XOne account has been temporarily suspended by an admin. You won't be able to log in until it's lifted. Contact your admin with any questions.`,
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}

export async function unsuspendUserAction(formData: FormData) {
  const admin = await requireCapability("canSuspendUsers");
  const userId = Number(formData.get("userId"));

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) fail("User not found.");
  assertRootTargetAllowed(admin, target);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isSuspended: false } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_UNSUSPENDED", targetUserId: userId,
      details: `Lifted suspension for ${target.fullName} (${target.username}).`,
    });
  });

  await notify("ACCOUNT_SUSPENDED", {
    userId,
    to: target.email,
    subject: "Your account suspension has been lifted",
    text: `Hi ${target.fullName},\n\nYour XOne account is no longer suspended — you can log in again.`,
  });

  revalidatePath("/admin/users");
  succeed(returnTo(formData));
}
