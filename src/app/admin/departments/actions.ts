"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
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

/** Errors go back to the create screen and keep the unit the person had picked. */
function failNew(message: string, unitId: number | null): never {
  const unit = unitId ? `&unit=${unitId}` : "";
  redirect(`${NEW_DEPARTMENT_PATH}?error=${encodeURIComponent(message)}${unit}`);
}

/** Creates a Department under a Unit. The unit is required; head and type are optional. */
export async function createDepartmentAction(formData: FormData) {
  const actor = await requireCapability("canManageDepartments");
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const unitIdRaw = String(formData.get("unitId") ?? "").trim();
  const unitId = /^\d+$/.test(unitIdRaw) ? Number(unitIdRaw) : null;
  const hodRaw = String(formData.get("hodId") ?? "").trim();
  const hodId = /^\d+$/.test(hodRaw) ? Number(hodRaw) : null;
  const kindRaw = String(formData.get("kind") ?? "").trim();
  const kind = VALID_KINDS.has(kindRaw) ? (kindRaw as "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION") : null;

  if (!unitId) failNew("Choose a unit for this department.", null);
  if (!name) failNew("Department name is required.", unitId);
  if (name.length > 80) failNew("Department name must be 80 characters or fewer.", unitId);

  const unit = await prisma.unit.findUnique({ where: { id: unitId }, select: { id: true, name: true } });
  if (!unit) failNew("That unit no longer exists. Choose another.", null);

  if (hodId !== null) {
    const candidate = await prisma.user.findUnique({ where: { id: hodId }, select: { isActive: true, isSuspended: true } });
    if (!candidate) failNew("The selected head does not exist.", unitId);
    if (!candidate.isActive || candidate.isSuspended) failNew("The head must be an active, non-suspended person.", unitId);
  }

  try {
    await prisma.$transaction(async (tx) => {
      const department = await tx.department.create({ data: { name, unitId: unit.id, hodId, kind } });
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: actor.id, action: "DEPARTMENT_CREATED",
        details: `Created department #${department.id} "${name}" in unit "${unit.name}"${kind ? `, type ${kind}` : ""}${hodId ? `, head user #${hodId}` : ""}.`,
      });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      failNew("A department with that name already exists.", unitId);
    }
    throw error;
  }

  revalidatePath("/admin/departments");
  redirect(`/admin/departments?notice=${encodeURIComponent(`Created "${name}" in ${unit.name}.`)}`);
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
  const unitRaw = formData.get("unitId");
  const unitId = unitRaw === null ? undefined : String(unitRaw).trim() ? Number(unitRaw) : null;

  if (hodId != null) {
    const candidate = await prisma.user.findUnique({ where: { id: hodId }, select: { id: true, isActive: true, isSuspended: true } });
    if (!candidate) fail("Selected HOD does not exist.", back);
    if (!candidate.isActive || candidate.isSuspended) fail("Selected HOD must be an active, non-suspended user.", back);
  }

  await prisma.$transaction(async (tx) => {
    const before = await tx.department.findUnique({ where: { id: departmentId }, select: { id: true, name: true, hodId: true, active: true, kind: true, unitId: true } });
    if (!before) throw new Error("Department not found.");

    await tx.department.update({ where: { id: departmentId }, data: { hodId, active, kind, ...(unitId !== undefined ? { unitId } : {}) } });

    if (before.hodId !== hodId) {
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: actor.id, action: before.hodId == null ? "DEPARTMENT_HOD_ASSIGNED" : "DEPARTMENT_HOD_CHANGED",
        targetUserId: hodId ?? undefined,
        details: `Department "${before.name}" (#${departmentId}) HOD: ${JSON.stringify({ before: before.hodId, after: hodId })}`,
      });
    }
    if (unitId !== undefined && before.unitId !== unitId) {
      await writeOperationalAudit(tx, {
        category: "ADMIN", actorId: actor.id, action: "DEPARTMENT_UNIT_CHANGED",
        details: `Department "${before.name}" (#${departmentId}) unit: ${JSON.stringify({ before: before.unitId, after: unitId })}`,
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
