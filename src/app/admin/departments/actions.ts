"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";

function fail(message: string): never {
  redirect(`/admin/departments?error=${encodeURIComponent(message)}`);
}

export async function createDepartmentAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Department name is required.");

  try {
    await prisma.$transaction(async (tx) => {
      const department = await tx.department.create({ data: { name } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "DEPARTMENT_CREATED", details: `Created department #${department.id} "${name}".` });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A department with that name already exists.");
    }
    throw error;
  }

  revalidatePath("/admin/departments");
  redirect("/admin/departments");
}

export async function deleteDepartmentAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  const departmentId = Number(formData.get("departmentId"));

  const usersWithDepartment = await prisma.user.count({
    where: { departmentId },
  });
  if (usersWithDepartment > 0) {
    fail("Reassign users off this department before deleting it.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.department.delete({ where: { id: departmentId } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "DEPARTMENT_DELETED", details: `Deleted unused department #${departmentId}.` });
  });

  revalidatePath("/admin/departments");
  redirect("/admin/departments");
}
