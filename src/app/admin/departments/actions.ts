"use server";


import { departmentVisibility, canOpenDepartment } from "@/lib/departmentVisibility";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { changeDepartmentHead } from "@/lib/reporting/departmentHead";
import { DomainError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin, requireCapability } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";

function returnPath(formData: FormData): string {
  const raw = String(formData.get("returnTo") ?? "");
  return raw.startsWith("/admin/departments") && !raw.includes("//") && !raw.includes("?") ? raw : "/admin/departments";
}

function fail(message: string, base = "/admin/departments"): never {
  redirect(`${base}?error=${encodeURIComponent(message)}`);
}

const VALID_KINDS = new Set(["DEVELOPMENT", "PMO", "SHARED_FUNCTION"]);
const NEW_DEPARTMENT_PATH = "/admin/departments/new";

function failNew(message: string): never {
  redirect(`${NEW_DEPARTMENT_PATH}?error=${encodeURIComponent(message)}`);
}

/** Creates an independent Department; head and type are optional. */
export async function createDepartmentAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  if (departmentVisibility(actor) !== null) failNew("All-department access is required to create a department.");
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const hodRaw = String(formData.get("hodId") ?? "").trim();
  const hodId = /^\d+$/.test(hodRaw) ? Number(hodRaw) : null;
  const kindRaw = String(formData.get("kind") ?? "").trim();
  const kind = VALID_KINDS.has(kindRaw) ? (kindRaw as "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION") : null;

  if (!name) failNew("Department name is required.");
  if (name.length > 80) failNew("Department name must be 80 characters or fewer.");

  if (hodId !== null) {
    const candidate = await prisma.user.findUnique({ where: { id: hodId }, select: { isActive: true, isSuspended: true } });
    if (!candidate) failNew("The selected head does not exist.");
    if (!candidate.isActive || candidate.isSuspended) failNew("The head must be an active, non-suspended person.");
  }

  try {
    await prisma.$transaction(async (tx) => {
      const department = await tx.department.create({ data: { name, hodId, kind } });
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: actor.id, action: "DEPARTMENT_CREATED",
        details: `Created department #${department.id} "${name}"${kind ? `, type ${kind}` : ""}${hodId ? `, head user #${hodId}` : ""}.`,
      });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      failNew("A department with that name already exists.");
    }
    throw error;
  }

  revalidatePath("/admin/departments");
  redirect(`/admin/departments?notice=${encodeURIComponent(`Created "${name}".`)}`);
}

export async function deleteDepartmentAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  const departmentId = Number(formData.get("departmentId"));
  if (!canOpenDepartment(actor, departmentId)) fail("You do not have access to this department.");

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

/** Head-only editor on the department page. */
export async function changeDepartmentHeadAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  const departmentId = Number(formData.get("departmentId"));
  const back = Number.isSafeInteger(departmentId) && departmentId > 0 ? `/admin/departments/${departmentId}` : "/admin/departments";
  if (!isSuperAdmin(actor)) fail("Only a Super Admin can change the head of department.", back);
  const raw = String(formData.get("hodId") ?? "").trim();
  const hodId = raw ? Number(raw) : null;
  try {
    await changeDepartmentHead(departmentId, hodId, actor.id);
  } catch (error) {
    if (error instanceof DomainError) fail(error.message, back);
    throw error;
  }
  revalidatePath("/admin/departments", "layout");
  revalidatePath("/admin/projects", "layout");
  revalidatePath("/resources", "layout");
  redirect(`${back}?headSaved=1`);
}

/**
 * Updates a Department's HOD / active / kind. Does not touch users, projects, historical
 * Performance snapshots or assignment history -- see src/lib/reporting/authority.ts for how a
 * HOD change is read; nothing here rewrites past reporting decisions, only the current pointer.
 * One User may be HOD of multiple Departments -- hodId is deliberately not unique.
 */
export async function updateDepartmentAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  const departmentId = Number(formData.get("departmentId"));
  const back = returnPath(formData);
  const hodRaw = String(formData.get("hodId") ?? "").trim();
  const hodId = hodRaw ? Number(hodRaw) : null;
  const active = formData.get("active") === "on";
  const kindRaw = String(formData.get("kind") ?? "").trim();
  const kind = kindRaw && VALID_KINDS.has(kindRaw) ? (kindRaw as "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION") : null;


  if (hodId != null) {
    const candidate = await prisma.user.findUnique({ where: { id: hodId }, select: { id: true, isActive: true, isSuspended: true } });
    if (!candidate) fail("Selected HOD does not exist.", back);
    if (!candidate.isActive || candidate.isSuspended) fail("Selected HOD must be an active, non-suspended user.", back);
  }

  await prisma.$transaction(async (tx) => {
    const before = await tx.department.findUnique({ where: { id: departmentId }, select: { id: true, name: true, hodId: true, active: true, kind: true, unitId: true } });
    if (!before) throw new Error("Department not found.");
    if (before.hodId !== hodId && !isSuperAdmin(actor)) fail("Only a Super Admin can change the head of department.", back);

    await tx.department.update({ where: { id: departmentId }, data: { hodId, active, kind } });

    if (before.hodId !== hodId) {
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: actor.id, action: before.hodId == null ? "DEPARTMENT_HOD_ASSIGNED" : "DEPARTMENT_HOD_CHANGED",
        targetUserId: hodId ?? undefined,
        details: `Department "${before.name}" (#${departmentId}) HOD: ${JSON.stringify({ before: before.hodId, after: hodId })}`,
      });
    }
    if (before.active !== active || before.kind !== kind) {
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: actor.id, action: "DEPARTMENT_UPDATED",
        details: `Department "${before.name}" (#${departmentId}) updated: ${JSON.stringify({ before: { active: before.active, kind: before.kind }, after: { active, kind } })}`,
      });
    }
  }, { isolationLevel: "Serializable" });

  revalidatePath("/admin/departments");
  revalidatePath(back);
  redirect(back);
}
