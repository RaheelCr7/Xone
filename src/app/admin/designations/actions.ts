"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

function fail(message: string): never {
  redirect(`/admin/designations?error=${encodeURIComponent(message)}`);
}

export async function createDesignationAction(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Designation name is required.");

  try {
    await prisma.designation.create({ data: { name } });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A designation with that name already exists.");
    }
    throw error;
  }

  revalidatePath("/admin/designations");
  redirect("/admin/designations");
}

export async function deleteDesignationAction(formData: FormData) {
  await requireAdmin();
  const designationId = Number(formData.get("designationId"));

  const usersWithDesignation = await prisma.user.count({
    where: { designationId, isActive: true },
  });
  if (usersWithDesignation > 0) {
    fail("Reassign users off this designation before deleting it.");
  }

  await prisma.designation.delete({ where: { id: designationId } });

  revalidatePath("/admin/designations");
  redirect("/admin/designations");
}

export async function addKpiAction(formData: FormData) {
  await requireAdmin();
  const designationId = Number(formData.get("designationId"));
  const text = String(formData.get("text") ?? "").trim();
  if (!text) fail("KPI text can't be empty.");

  const count = await prisma.kpi.count({ where: { designationId } });
  await prisma.kpi.create({ data: { designationId, text, order: count } });

  revalidatePath("/admin/designations");
  redirect("/admin/designations");
}

export async function updateKpiAction(formData: FormData) {
  await requireAdmin();
  const kpiId = Number(formData.get("kpiId"));
  const text = String(formData.get("text") ?? "").trim();
  if (!text) fail("KPI text can't be empty.");

  await prisma.kpi.update({ where: { id: kpiId }, data: { text } });

  revalidatePath("/admin/designations");
  redirect("/admin/designations");
}

export async function deleteKpiAction(formData: FormData) {
  await requireAdmin();
  const kpiId = Number(formData.get("kpiId"));

  await prisma.kpi.delete({ where: { id: kpiId } });

  revalidatePath("/admin/designations");
  redirect("/admin/designations");
}
