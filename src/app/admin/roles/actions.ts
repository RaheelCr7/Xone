"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

function fail(message: string): never {
  redirect(`/admin/roles?error=${encodeURIComponent(message)}`);
}

function flags(formData: FormData) {
  return {
    isTopOfHierarchy: formData.get("isTopOfHierarchy") === "on",
    seesFullOverview: formData.get("seesFullOverview") === "on",
    warningPolicyApplies: formData.get("warningPolicyApplies") === "on",
  };
}

export async function createRoleAction(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Role name is required.");

  try {
    await prisma.role.create({ data: { name, ...flags(formData) } });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A role with that name already exists.");
    }
    throw error;
  }

  revalidatePath("/admin/roles");
  redirect("/admin/roles");
}

export async function updateRoleAction(formData: FormData) {
  await requireAdmin();
  const roleId = Number(formData.get("roleId"));
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Role name is required.");

  try {
    await prisma.role.update({ where: { id: roleId }, data: { name, ...flags(formData) } });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A role with that name already exists.");
    }
    throw error;
  }

  revalidatePath("/admin/roles");
  redirect("/admin/roles");
}

export async function deleteRoleAction(formData: FormData) {
  await requireAdmin();
  const roleId = Number(formData.get("roleId"));

  const usersWithRole = await prisma.user.count({ where: { roleId, isActive: true } });
  if (usersWithRole > 0) {
    fail("Reassign users off this role before deleting it.");
  }

  await prisma.role.delete({ where: { id: roleId } });

  revalidatePath("/admin/roles");
  redirect("/admin/roles");
}
