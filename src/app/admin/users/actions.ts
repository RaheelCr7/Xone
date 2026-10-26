"use server";

import { revalidatePath } from "next/cache";
import { parseDiscipline } from "@/lib/discipline";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability, hashPassword, isSuperAdmin } from "@/lib/auth";
import { hasActiveDirectReports, isSelfOrDescendant } from "@/lib/hierarchy";
import { notify } from "@/lib/email";
import { writeOperationalAudit } from "@/lib/auditLog";
import { isValidGrade, normalizeEmployeeNo, normalizeGrade, parseEmploymentType, parseJoiningDate } from "@/lib/employeeRecord";
import { generateTempPassword, parseCsv, suggestUsername, toImportRows, type ImportResult } from "@/lib/userImport";
import { failure, succeed as importSucceeded, type ActionResult } from "@/lib/actionResult";
import { field, parseForm } from "@/lib/forms";
import { z } from "zod";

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
  redirect(query ? `${path}${path.includes("?") ? "&" : "?"}${query}` : path);
}

function withParam(path: string, key: string, value: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

/** Fail back to where the admin was (list, person tab, add form) instead of always the list. */
function failTo(path: string, message: string): never {
  redirect(withParam(path, "error", message));
}

function assertRootTargetAllowed(admin: Parameters<typeof isSuperAdmin>[0], target: { isSuperAdmin: boolean; isAdmin: boolean; roleId: number | null }) {
  if ((target.isSuperAdmin || (target.isAdmin && target.roleId === null)) && !isSuperAdmin(admin)) {
    fail("Only a Super Admin can change a Super Admin account.");
  }
}

const REQUIRED_CREATE_FIELDS = "Name, username and password are required.";
const createUserSchema = z.object({
  fullName: field.text(REQUIRED_CREATE_FIELDS),
  username: field.text(REQUIRED_CREATE_FIELDS),
  email: field.optionalEmail("Enter a valid email address."),
  password: z.string({ error: REQUIRED_CREATE_FIELDS }).min(1, REQUIRED_CREATE_FIELDS).min(8, "Password must be at least 8 characters."),
  roleId: field.id("Choose a level."),
  departmentId: field.optionalId(),
  discipline: z.any().transform((value) => parseDiscipline(value ?? null)),
  jobTitle: field.optionalText(),
  reportsToId: field.optionalId(),
});

export async function createUserAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");
  const bad: (message: string) => never = (message) => failTo("/admin/users/new", message);

  const parsed = parseForm(createUserSchema, formData);
  if (!parsed.ok) bad(parsed.error);
  const { fullName, username, email, password, roleId, departmentId: departmentIdInput, discipline, jobTitle, reportsToId } = parsed.data;

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) return bad("Invalid level.");

  if (role.isTopOfHierarchy) {
    if (reportsToId) bad("A top-of-hierarchy level can't have a manager.");
  } else {
    if (!reportsToId) bad("Choose who this person reports to.");
    const manager = await prisma.user.findUnique({ where: { id: reportsToId! } });
    if (!manager || !manager.isActive) bad("Selected manager is not valid.");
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
      bad("That username or email is already taken.");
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
  if (!target) failTo(returnTo(formData), "User not found.");
  if ((target.isSuperAdmin || (target.isAdmin && target.roleId === null)) && !isSuperAdmin(admin)) failTo(returnTo(formData), "Only a Super Admin can change a Super Admin account.");

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) failTo(returnTo(formData), "Invalid staff role.");

  if (role.isTopOfHierarchy) {
    if (reportsToId) failTo(returnTo(formData), "A top-of-hierarchy role can't have a manager.");
  } else {
    if (!reportsToId) failTo(returnTo(formData), "Choose a manager.");
    if (reportsToId === userId) failTo(returnTo(formData), "A user can't report to themselves.");

    const wouldCycle = await isSelfOrDescendant(userId, reportsToId);
    if (wouldCycle) failTo(returnTo(formData), "Can't set a manager who reports (directly or indirectly) to this person.");

    const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
    if (!manager || !manager.isActive) failTo(returnTo(formData), "Selected manager is not valid.");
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
  if (!isSuperAdmin(admin)) failTo(returnTo(formData), "Only a Super Admin can grant or revoke Super Admin access.");

  const userId = Number(formData.get("userId"));
  const isAdminFlag = formData.get("isAdmin") === "on";
  if (userId === admin.id && !isAdminFlag) failTo(returnTo(formData), "A Super Admin cannot revoke their own last root access.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) failTo(returnTo(formData), "User not found.");
  if (target.roleId !== null) failTo(returnTo(formData), "This user has a staff role — use the Admin Role picker instead.");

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
  if (!target) failTo(returnTo(formData), "User not found.");
  if (target.roleId === null) failTo(returnTo(formData), "Super Admin accounts don't use Admin Roles.");

  let adminRoleName = "none";
  if (adminRoleId !== null) {
    const adminRole = await prisma.adminRole.findUnique({ where: { id: adminRoleId } });
    if (!adminRole) failTo(returnTo(formData), "Invalid Admin Role.");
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
  if (!target) failTo(returnTo(formData), "User not found.");

  const emailRaw = String(formData.get("email") ?? "").trim();
  const phoneNumber = String(formData.get("phoneNumber") ?? "").trim();
  const removeImage = formData.get("removeImage") === "on";
  const image = formData.get("image");

  const email = emailRaw || null;
  if (email && !EMAIL_PATTERN.test(email)) {
    failTo(returnTo(formData), "Enter a valid email address.");
  }

  const data: {
    email: string | null;
    phoneNumber: string | null;
    profileImage?: Uint8Array<ArrayBuffer> | null;
    profileImageMimeType?: string | null;
  } = { email, phoneNumber: phoneNumber || null };

  if (image instanceof File && image.size > 0) {
    if (!ALLOWED_IMAGE_TYPES.has(image.type)) {
      failTo(returnTo(formData), "Images must be JPEG, PNG, GIF, or WebP.");
    }
    if (image.size > MAX_IMAGE_BYTES) {
      failTo(returnTo(formData), "Image is too large — 5MB max.");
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
      failTo(returnTo(formData), "That email address is already in use.");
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
  if (!target) failTo(returnTo(formData), "User not found.");
  const targetIsRoot = target.isSuperAdmin || (target.isAdmin && target.roleId === null);
  if (targetIsRoot && !isSuperAdmin(admin)) failTo(returnTo(formData), "Super Admin credentials can only be changed by another Super Admin.");
  if (!isSuperAdmin(admin) && target.isAdmin && target.id !== admin.id) failTo(returnTo(formData), "You cannot reset a higher-privilege administrator.");

  if (password.length < 8) failTo(returnTo(formData), "Password must be at least 8 characters.");
  if (password !== confirmPassword) failTo(returnTo(formData), "Passwords do not match.");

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

  if (userId === admin.id) failTo(returnTo(formData), "You can't remove your own account.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) failTo(returnTo(formData), "User not found.");
  assertRootTargetAllowed(admin, target);

  if (await hasActiveDirectReports(userId)) {
    failTo(returnTo(formData), "Reassign this person's direct reports to another manager before removing them.");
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
  if (!target) failTo(returnTo(formData), "User not found.");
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

  if (userId === admin.id) failTo(returnTo(formData), "You can't suspend your own account.");

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) failTo(returnTo(formData), "User not found.");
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
  if (!target) failTo(returnTo(formData), "User not found.");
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

const FIELD_LABELS: Record<string, string> = {
  jobTitle: "job title",
  discipline: "discipline",
  departmentId: "department",
  reportsToId: "reporting line",
  roleId: "level",
  employeeNo: "employee number",
  employmentType: "employment type",
  grade: "grade",
  joiningDate: "joining date",
};

/** One field at a time, from the in-place editors on the person page. */
export async function updateUserFieldAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");
  const back = returnTo(formData);
  const bad: (message: string) => never = (message) => failTo(back, message);

  const userId = Number(formData.get("userId"));
  const field = String(formData.get("field") ?? "");
  const value = String(formData.get("value") ?? "").trim();
  if (!FIELD_LABELS[field]) bad("Unknown field.");

  const target = await prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
  if (!target) return bad("User not found.");
  if ((target.isSuperAdmin || (target.isAdmin && target.roleId === null)) && !isSuperAdmin(admin)) {
    bad("Only a Super Admin can change a Super Admin account.");
  }

  const data: {
    jobTitle?: string | null;
    discipline?: ReturnType<typeof parseDiscipline>;
    departmentId?: number | null;
    reportsToId?: number | null;
    roleId?: number;
    employeeNo?: string | null;
    employmentType?: ReturnType<typeof parseEmploymentType>;
    grade?: string | null;
    joiningDate?: Date | null;
  } = {};
  let detail = "";

  if (field === "jobTitle") {
    data.jobTitle = value || null;
    detail = `Job title of ${target.fullName}: "${target.jobTitle ?? "—"}" → "${value || "—"}".`;
  } else if (field === "discipline") {
    const discipline = parseDiscipline(value);
    if (value && !discipline) bad("Unknown discipline.");
    data.discipline = discipline;
    detail = `Discipline of ${target.fullName}: ${target.discipline ?? "—"} → ${discipline ?? "—"}.`;
  } else if (field === "departmentId") {
    const departmentId = value ? Number(value) : null;
    if (target.role?.departmentId != null && departmentId !== target.role.departmentId) {
      bad(`Department comes from this person's level (${target.role.name}). Change the level instead.`);
    }
    const department = departmentId ? await prisma.department.findUnique({ where: { id: departmentId } }) : null;
    if (departmentId && !department) bad("Unknown department.");
    data.departmentId = departmentId;
    detail = `Department of ${target.fullName} set to ${department?.name ?? "none"}.`;
  } else if (field === "reportsToId") {
    if (!target.role) bad("Super Admin accounts don't report to anyone.");
    if (target.role!.isTopOfHierarchy) bad(`${target.role!.name} is top of the hierarchy and has no manager.`);
    const reportsToId = Number(value);
    if (!reportsToId) bad("Choose who this person reports to.");
    if (reportsToId === userId) bad("A person can't report to themselves.");
    if (await isSelfOrDescendant(userId, reportsToId)) bad("That person already reports (directly or indirectly) to them.");
    const manager = await prisma.user.findUnique({ where: { id: reportsToId } });
    if (!manager || !manager.isActive) bad("Selected manager is not valid.");
    data.reportsToId = reportsToId;
    detail = `${target.fullName} now reports to ${manager!.fullName}.`;
  } else if (field === "employeeNo") {
    const employeeNo = normalizeEmployeeNo(value);
    if (employeeNo) {
      const taken = await prisma.user.findUnique({ where: { employeeNo }, select: { id: true, fullName: true } });
      if (taken && taken.id !== userId) bad(`Employee number ${employeeNo} already belongs to ${taken.fullName}.`);
    }
    data.employeeNo = employeeNo;
    detail = `Employee number of ${target.fullName}: ${target.employeeNo ?? "—"} → ${employeeNo ?? "—"}.`;
  } else if (field === "employmentType") {
    const employmentType = parseEmploymentType(value);
    if (value && !employmentType) bad("Unknown employment type.");
    data.employmentType = employmentType;
    detail = `Employment type of ${target.fullName}: ${target.employmentType ?? "—"} → ${employmentType ?? "—"}.`;
  } else if (field === "joiningDate") {
    const joiningDate = value ? parseJoiningDate(value) : null;
    if (value && !joiningDate) bad("Enter a valid joining date.");
    data.joiningDate = joiningDate;
    detail = `Joining date of ${target.fullName}: ${target.joiningDate?.toISOString().slice(0, 10) ?? "—"} → ${value || "—"}.`;
  } else if (field === "grade") {
    // Grade is pay-band information: only a Super Admin can see or change it.
    if (!isSuperAdmin(admin)) bad("Only a Super Admin can change grade.");
    const grade = normalizeGrade(value);
    if (!isValidGrade(grade)) bad("Grade must look like L1 to L20.");
    data.grade = grade;
    detail = `Grade of ${target.fullName} changed.`;
  } else if (field === "roleId") {
    const roleId = Number(value);
    const role = roleId ? await prisma.role.findUnique({ where: { id: roleId } }) : null;
    if (!role) return bad("Choose a level.");
    if (role.isTopOfHierarchy) data.reportsToId = null;
    else if (target.reportsToId === null) bad("Set who this person reports to first, then change their level.");
    data.roleId = role.id;
    if (role.departmentId != null) data.departmentId = role.departmentId;
    detail = `Level of ${target.fullName}: ${target.role?.name ?? "—"} → ${role.name}.`;
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_UPDATED", targetUserId: userId,
      details: detail || `Changed ${FIELD_LABELS[field]} for ${target.fullName}.`,
    });
  });

  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  succeed(back, `notice=${encodeURIComponent(`Saved ${FIELD_LABELS[field]}.`)}`);
}

/** Set department / reports-to / suspend for many people at once; skips what isn't allowed and says so. */
export async function bulkUpdateUsersAction(formData: FormData) {
  const back = returnTo(formData);
  const op = String(formData.get("op") ?? "");
  const value = String(formData.get("value") ?? "").trim();
  const userIds = [...new Set(formData.getAll("userIds").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (userIds.length === 0) failTo(back, "Select at least one person first.");

  const admin = op === "suspend" ? await requireCapability("canSuspendUsers") : await requireCapability("canManageUsers");
  const targets = await prisma.user.findMany({ where: { id: { in: userIds } }, include: { role: true } });
  let changed = 0;
  const skipped: string[] = [];

  if (op === "department") {
    const departmentId = value ? Number(value) : null;
    const department = departmentId ? await prisma.department.findUnique({ where: { id: departmentId } }) : null;
    if (!department) failTo(back, "Choose a department.");
    for (const target of targets) {
      if (target.role?.departmentId != null && target.role.departmentId !== department.id) {
        skipped.push(`${target.fullName} (department comes from their level)`);
        continue;
      }
      if (target.departmentId === department.id) continue;
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: target.id }, data: { departmentId: department.id } });
        await writeOperationalAudit(tx, {
          category: "ADMIN", actorId: admin.id, action: "USER_UPDATED", targetUserId: target.id,
          details: `Department of ${target.fullName} set to ${department.name} (bulk).`,
        });
      });
      changed += 1;
    }
  } else if (op === "reportsTo") {
    const managerId = Number(value);
    const manager = managerId ? await prisma.user.findUnique({ where: { id: managerId } }) : null;
    if (!manager || !manager.isActive) failTo(back, "Choose a valid manager.");
    for (const target of targets) {
      if (!target.role || target.role.isTopOfHierarchy) {
        skipped.push(`${target.fullName} (no manager at this level)`);
        continue;
      }
      if (target.id === manager.id || (await isSelfOrDescendant(target.id, manager.id))) {
        skipped.push(`${target.fullName} (would create a loop)`);
        continue;
      }
      if (target.reportsToId === manager.id) continue;
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: target.id }, data: { reportsToId: manager.id } });
        await writeOperationalAudit(tx, {
          category: "ADMIN", actorId: admin.id, action: "USER_UPDATED", targetUserId: target.id,
          details: `${target.fullName} now reports to ${manager.fullName} (bulk).`,
        });
      });
      changed += 1;
    }
  } else if (op === "suspend") {
    for (const target of targets) {
      if (target.id === admin.id) {
        skipped.push(`${target.fullName} (that's you)`);
        continue;
      }
      if ((target.isSuperAdmin || (target.isAdmin && target.roleId === null)) && !isSuperAdmin(admin)) {
        skipped.push(`${target.fullName} (Super Admin)`);
        continue;
      }
      if (target.isSuspended || !target.isActive) continue;
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: target.id }, data: { isSuspended: true } });
        await writeOperationalAudit(tx, {
          category: "ADMIN", actorId: admin.id, action: "USER_SUSPENDED", targetUserId: target.id,
          details: `Suspended ${target.fullName} (${target.username}) (bulk).`,
        });
      });
      await notify("ACCOUNT_SUSPENDED", {
        userId: target.id,
        to: target.email,
        subject: "Your account has been temporarily suspended",
        text: `Hi ${target.fullName},\n\nYour XOne account has been temporarily suspended by an admin. You won't be able to log in until it's lifted. Contact your admin with any questions.`,
      });
      changed += 1;
    }
  } else {
    failTo(back, "Unknown bulk action.");
  }

  revalidatePath("/admin/users");
  const notice = `Updated ${changed} ${changed === 1 ? "person" : "people"}.${skipped.length ? ` Skipped: ${skipped.join("; ")}.` : ""}`;
  succeed(back, `notice=${encodeURIComponent(notice)}`);
}

const MAX_IMPORT_ROWS = 500;

/** CSV import. Each row is created independently; the result lists temp passwords once and any row errors. */
export async function importUsersAction(_previous: ActionResult<ImportResult> | null, formData: FormData): Promise<ActionResult<ImportResult>> {
  const admin = await requireCapability("canManageUsers");
  const result: ImportResult = { created: [], errors: [] };

  const file = formData.get("file");
  const pasted = String(formData.get("csv") ?? "");
  const text = file instanceof File && file.size > 0 ? await file.text() : pasted;
  const rows = toImportRows(parseCsv(text));
  if (rows.length === 0) return failure("No rows found. Add a header line (Name, Email, Level, Department, Job title, Reports to) and at least one person.", "csv");
  if (rows.length > MAX_IMPORT_ROWS) return failure(`Import at most ${MAX_IMPORT_ROWS} people at a time.`, "csv");

  const defaultRoleId = Number(formData.get("defaultRoleId")) || null;
  const defaultDepartmentId = Number(formData.get("defaultDepartmentId")) || null;
  const defaultReportsToId = Number(formData.get("defaultReportsToId")) || null;

  const [roles, departments, users] = await Promise.all([
    prisma.role.findMany(),
    prisma.department.findMany(),
    prisma.user.findMany({ select: { id: true, fullName: true, username: true, email: true, isActive: true } }),
  ]);
  const roleByName = new Map(roles.map((r) => [r.name.toLowerCase(), r]));
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const departmentByName = new Map(departments.map((d) => [d.name.toLowerCase(), d]));
  const takenUsernames = new Set(users.map((u) => u.username.toLowerCase()));
  const takenEmails = new Set(users.flatMap((u) => (u.email ? [u.email.toLowerCase()] : [])));
  const managers = new Map<string, { id: number; isActive: boolean }>();
  for (const u of users) {
    managers.set(u.username.toLowerCase(), u);
    managers.set(u.fullName.toLowerCase(), u);
    if (u.email) managers.set(u.email.toLowerCase(), u);
  }
  const managerById = new Map(users.map((u) => [u.id, u]));

  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    const problem = (message: string) => result.errors.push({ row: line, message: `${row.fullName || "(no name)"}: ${message}` });

    if (!row.fullName) { problem("name is missing."); continue; }
    const email = row.email.toLowerCase() || null;
    if (email && !EMAIL_PATTERN.test(email)) { problem("email isn't valid."); continue; }
    if (email && takenEmails.has(email)) { problem("that email already belongs to someone."); continue; }

    const role = row.level ? roleByName.get(row.level.toLowerCase()) : defaultRoleId ? roleById.get(defaultRoleId) : undefined;
    if (!role) { problem(row.level ? `unknown level "${row.level}".` : "no level given and no default chosen."); continue; }

    let departmentId: number | null = role.departmentId;
    if (departmentId === null) {
      if (row.department) {
        const department = departmentByName.get(row.department.toLowerCase());
        if (!department) { problem(`unknown department "${row.department}".`); continue; }
        departmentId = department.id;
      } else departmentId = defaultDepartmentId;
    }

    let reportsToId: number | null = null;
    if (!role.isTopOfHierarchy) {
      const manager = row.reportsTo ? managers.get(row.reportsTo.toLowerCase()) : defaultReportsToId ? managerById.get(defaultReportsToId) : undefined;
      if (!manager || !manager.isActive) { problem(row.reportsTo ? `couldn't find an active manager "${row.reportsTo}".` : "no manager given and no default chosen."); continue; }
      reportsToId = manager.id;
    }

    const username = row.username ? row.username.toLowerCase() : suggestUsername(row.fullName, takenUsernames);
    if (takenUsernames.has(username)) { problem(`username "${username}" is already taken.`); continue; }

    const password = generateTempPassword();
    const passwordHash = await hashPassword(password);
    try {
      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { fullName: row.fullName, username, email, passwordHash, roleId: role.id, departmentId, jobTitle: row.jobTitle || null, reportsToId, isAdmin: false },
        });
        await writeOperationalAudit(tx, {
          category: "ADMIN", actorId: admin.id, action: "USER_CREATED", targetUserId: user.id,
          details: `Imported ${row.fullName} (${username}), level "${role.name}".`,
        });
        return user;
      });
      takenUsernames.add(username);
      if (email) takenEmails.add(email);
      const entry = { id: created.id, isActive: true, fullName: row.fullName, username, email };
      managers.set(username, entry);
      managers.set(row.fullName.toLowerCase(), entry);
      managerById.set(created.id, entry);
      result.created.push({ row: line, fullName: row.fullName, username, password });
    } catch (error: unknown) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") problem("username or email is already taken.");
      else throw error;
    }
  }

  revalidatePath("/admin/users");
  return importSucceeded(result);
}
