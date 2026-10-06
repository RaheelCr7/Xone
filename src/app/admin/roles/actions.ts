"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { activateKpiTemplate, createKpiTemplateDraft, createReviewPeriod, retireKpiTemplate, ReviewWorkflowError, transitionReviewPeriod } from "@/lib/scoring";

function fail(message: string, path = "/admin/roles"): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`);
}

function kpiPath(roleId?: number | null) {
  return roleId ? `/admin/kpis?role=${roleId}` : "/admin/kpis";
}

async function roleIdOfKpi(kpiId: number) {
  return (await prisma.kpi.findUnique({ where: { id: kpiId }, select: { roleId: true } }))?.roleId ?? null;
}

async function roleIdOfTemplate(templateId: number) {
  return (await prisma.kpiTemplate.findUnique({ where: { id: templateId }, select: { roleId: true } }))?.roleId ?? null;
}

function flags(formData: FormData) {
  return {
    isTopOfHierarchy: formData.get("isTopOfHierarchy") === "on",
    warningPolicyApplies: formData.get("warningPolicyApplies") === "on",
    notificationsEnabled: formData.get("notificationsEnabled") === "on",
    departmentId: Number(formData.get("departmentId")) || null,
  };
}

export async function createRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Role name is required.", "/admin/roles?new=1");

  let createdId = 0;
  try {
    await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({ data: { name, ...flags(formData) } });
      createdId = role.id;
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_CREATED", details: `Created staff role #${role.id} "${name}".` });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A role with that name already exists.", "/admin/roles?new=1");
    }
    throw error;
  }

  revalidatePath("/admin/roles");
  redirect(`/admin/roles?role=${createdId}`);
}

export async function updateRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = `/admin/roles?role=${roleId}`;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Role name is required.", back);

  try {
    await prisma.$transaction(async (tx) => {
      const data = { name, ...flags(formData) };
      await tx.role.update({ where: { id: roleId }, data });
      // People in the role sit under the role's department.
      if (data.departmentId) await tx.user.updateMany({ where: { roleId }, data: { departmentId: data.departmentId } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_UPDATED", details: `Updated staff role #${roleId} "${name}".` });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A role with that name already exists.", back);
    }
    throw error;
  }

  revalidatePath("/admin/roles");
  redirect(`${back}&saved=1`);
}

export async function deleteRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = `/admin/roles?role=${roleId}`;

  const usersWithRole = await prisma.user.count({ where: { roleId } });
  if (usersWithRole > 0) {
    fail("Reassign users off this role before deleting it.", back);
  }
  const [templates, historicalReviews, requests] = await Promise.all([
    prisma.kpiTemplate.count({ where: { roleId } }),
    prisma.weeklyScore.count({ where: { staffRoleIdAtTime: roleId } }),
    prisma.resourceRequest.count({ where: { requiredStaffRoleId: roleId } }),
  ]);
  if (templates > 0 || historicalReviews > 0 || requests > 0) {
    fail("This role has template, review, or request history and cannot be deleted.", back);
  }

  await prisma.$transaction(async (tx) => {
    await tx.role.delete({ where: { id: roleId } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_DELETED", details: `Deleted unused staff role #${roleId}.` });
  });

  revalidatePath("/admin/roles");
  redirect("/admin/roles");
}

export async function addKpiAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = kpiPath(roleId);
  const text = String(formData.get("text") ?? "").trim();
  const weight = Number(formData.get("weight")) || 0;
  if (!text) fail("KPI text can't be empty.", back);
  if (weight < 0) fail("Weight can't be negative.", back);

  const count = await prisma.kpi.count({ where: { roleId } });
  await prisma.$transaction(async (tx) => {
    const kpi = await tx.kpi.create({ data: { roleId, text, weight, order: count } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "ROLE_KPI_CREATED", details: `Created KPI #${kpi.id} for role #${roleId}.` });
  });

  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function updateKpiAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const kpiId = Number(formData.get("kpiId"));
  const back = kpiPath(await roleIdOfKpi(kpiId));
  const text = String(formData.get("text") ?? "").trim();
  const weight = Number(formData.get("weight")) || 0;
  if (!text) fail("KPI text can't be empty.", back);
  if (weight < 0) fail("Weight can't be negative.", back);

  await prisma.$transaction(async (tx) => {
    await tx.kpi.update({ where: { id: kpiId }, data: { text, weight } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "ROLE_KPI_UPDATED", details: `Updated KPI #${kpiId}.` });
  });

  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function deleteKpiAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const kpiId = Number(formData.get("kpiId"));
  const back = kpiPath(await roleIdOfKpi(kpiId));

  await prisma.$transaction(async (tx) => {
    await tx.kpi.delete({ where: { id: kpiId } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "ROLE_KPI_DELETED", details: `Deleted KPI #${kpiId}.` });
  });

  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function createTemplateFromRoleKpisAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = kpiPath(roleId);
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: { kpis: { orderBy: { order: "asc" } } },
  });
  if (!role) fail("Role not found.", back);
  try {
    await createKpiTemplateDraft({
      roleId,
      actorId: actor.id,
      items: role.kpis.map((kpi) => ({ text: kpi.text, weight: kpi.weight, order: kpi.order, type: kpi.type })),
    });
  } catch (error) {
    if (error instanceof ReviewWorkflowError) fail(error.message, back);
    throw error;
  }
  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function activateTemplateAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const templateId = Number(formData.get("templateId"));
  const back = kpiPath(await roleIdOfTemplate(templateId));
  const effectiveFrom = new Date(String(formData.get("effectiveFrom")));
  const rawUntil = String(formData.get("effectiveUntil") ?? "");
  const effectiveUntil = rawUntil ? new Date(rawUntil) : null;
  if (!templateId || Number.isNaN(effectiveFrom.getTime()) || (effectiveUntil && Number.isNaN(effectiveUntil.getTime()))) fail("Valid template dates are required.", back);
  try {
    await activateKpiTemplate(templateId, effectiveFrom, effectiveUntil, actor.id);
  } catch (error) {
    if (error instanceof ReviewWorkflowError) fail(error.message, back);
    throw error;
  }
  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function retireTemplateAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const templateId = Number(formData.get("templateId"));
  const back = kpiPath(await roleIdOfTemplate(templateId));
  const effectiveUntil = new Date(String(formData.get("effectiveUntil")));
  if (!templateId || Number.isNaN(effectiveUntil.getTime())) fail("A valid retirement date is required.", back);
  try {
    await retireKpiTemplate(templateId, effectiveUntil, actor.id);
  } catch (error) {
    if (error instanceof ReviewWorkflowError) fail(error.message, back);
    throw error;
  }
  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function createReviewPeriodAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const back = kpiPath();
  const type = String(formData.get("type")) as "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL";
  const label = String(formData.get("label") ?? "");
  const startDate = new Date(String(formData.get("startDate")));
  const endDate = new Date(String(formData.get("endDate")));
  const scoringDeadlineValue = String(formData.get("scoringDeadline") ?? "");
  const approvalDeadlineValue = String(formData.get("approvalDeadline") ?? "");
  try {
    await createReviewPeriod({
      type,
      actorId: actor.id,
      label,
      startDate,
      endDate,
      scoringDeadline: scoringDeadlineValue ? new Date(scoringDeadlineValue) : null,
      approvalDeadline: approvalDeadlineValue ? new Date(approvalDeadlineValue) : null,
    });
  } catch (error) {
    if (error instanceof ReviewWorkflowError) fail(error.message, back);
    throw error;
  }
  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

export async function transitionReviewPeriodAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const back = kpiPath();
  const reviewPeriodId = Number(formData.get("reviewPeriodId"));
  const status = String(formData.get("status")) as "OPEN" | "SCORING" | "APPROVAL" | "CLOSED";
  try {
    await transitionReviewPeriod(reviewPeriodId, status, actor.id);
  } catch (error) {
    if (error instanceof ReviewWorkflowError) fail(error.message, back);
    throw error;
  }
  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}

interface KpiPayloadRow {
  id: number;
  text: string;
  weight: number;
}

export async function batchUpdateKpisAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = kpiPath(roleId);
  const raw = String(formData.get("payload") ?? "[]");

  let rows: KpiPayloadRow[];
  try {
    rows = JSON.parse(raw);
  } catch {
    fail("Couldn't read KPI changes.", back);
  }

  if (rows.some((r) => !r.text.trim())) fail("KPI text can't be empty.", back);
  if (rows.some((r) => r.weight < 0)) fail("Weight can't be negative.", back);

  const existing = await prisma.kpi.findMany({ where: { roleId }, select: { id: true } });
  const existingIds = new Set(existing.map((k) => k.id));
  if (rows.some((r) => !existingIds.has(r.id))) fail("One of these KPIs no longer belongs to this role.", back);

  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      await tx.kpi.update({
        where: { id: r.id },
        data: { text: r.text.trim(), weight: r.weight },
      });
    }
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "ROLE_KPI_BATCH_UPDATED", details: `Updated ${rows.length} KPIs for role #${roleId}.` });
  });

  revalidatePath("/admin/kpis");
  revalidatePath("/admin/roles");
  redirect(back);
}
