"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { CAPABILITY_KEYS, type AdminCapability } from "@/lib/capabilities";
import { writeOperationalAudit } from "@/lib/auditLog";

function fail(message: string, roleId?: number): never {
  const role = roleId && Number.isInteger(roleId) ? `&role=${roleId}` : "";
  redirect(`/admin/admin-roles?error=${encodeURIComponent(message)}${role}`);
}

function capabilityFlags(formData: FormData) {
  return Object.fromEntries(CAPABILITY_KEYS.map((key) => [key, formData.get(key) === "on"])) as Partial<Record<AdminCapability, boolean>>;
}

export async function createAdminRoleAction(formData: FormData) {
  const admin = await requireCapability("canManageAdminRoles");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Admin Role name is required.");

  let createdId: number;
  try {
    createdId = await prisma.$transaction(async (tx) => {
      const role = await tx.adminRole.create({ data: { name, ...capabilityFlags(formData) } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: admin.id, action: "ADMIN_ROLE_CREATED", details: `Created Admin Role "${role.name}".` });
      return role.id;
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("An Admin Role with that name already exists.");
    }
    throw error;
  }

  revalidatePath("/admin/admin-roles");
  redirect(`/admin/admin-roles?role=${createdId}&saved=1`);
}

export async function updateAdminRoleAction(formData: FormData) {
  const admin = await requireCapability("canManageAdminRoles");
  const adminRoleId = Number(formData.get("adminRoleId"));
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Admin Role name is required.", adminRoleId);

  try {
    await prisma.$transaction(async (tx) => {
      const role = await tx.adminRole.update({ where: { id: adminRoleId }, data: { name, ...capabilityFlags(formData) } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: admin.id, action: "ADMIN_ROLE_UPDATED", details: `Updated Admin Role "${role.name}".` });
      return role;
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("An Admin Role with that name already exists.", adminRoleId);
    }
    throw error;
  }

  revalidatePath("/admin/admin-roles");
  revalidatePath("/admin/users");
  redirect(`/admin/admin-roles?role=${adminRoleId}&saved=1`);
}

export async function deleteAdminRoleAction(formData: FormData) {
  const admin = await requireCapability("canManageAdminRoles");
  const adminRoleId = Number(formData.get("adminRoleId"));

  const usersWithRole = await prisma.user.count({ where: { adminRoleId, isActive: true } });
  if (usersWithRole > 0) {
    fail("Reassign users off this Admin Role before deleting it.", adminRoleId);
  }

  const target = await prisma.adminRole.findUnique({ where: { id: adminRoleId } });
  await prisma.$transaction(async (tx) => {
    await tx.adminRole.delete({ where: { id: adminRoleId } });
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "ADMIN_ROLE_DELETED",
      details: target ? `Deleted Admin Role "${target.name}".` : undefined,
    });
  });

  revalidatePath("/admin/admin-roles");
  redirect("/admin/admin-roles");
}
