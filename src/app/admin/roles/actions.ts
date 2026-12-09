"use server";

import { CAPABILITY_KEYS, APP_ADMIN_CAPABILITIES, type AdminCapability } from "@/lib/capabilities";
import { SCORING_ENABLED, isScoringCapability } from "@/lib/features";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { parseHierarchyOrder } from "@/lib/staffRoleHierarchy";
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
    departmentId: null,
  };
}

function permissions(formData: FormData) {
  if (formData.get("permissionsIncluded") !== "on") return {};
  const data = Object.fromEntries(CAPABILITY_KEYS.filter(key => key !== "canManageAdminRoles" && (SCORING_ENABLED || !isScoringCapability(key))).map(key => [key, formData.get(key) === "on"])) as Partial<Record<AdminCapability, boolean>>;
  if (formData.has("resourceVisibility")) {
    const visibility = String(formData.get("resourceVisibility"));
    if (!["self", "projects", "all"].includes(visibility)) fail("Choose a valid resource visibility setting.");
    data.canViewResources = visibility !== "self";
    data.canViewAllResources = visibility === "all";
  }
  if (formData.has("departmentVisibility")) {
    const visibility = String(formData.get("departmentVisibility"));
    if (!["none", "own", "all"].includes(visibility)) fail("Choose a valid department visibility setting.");
    data.canViewDepartments = visibility !== "none";
    data.canViewAllDepartments = visibility === "all";
  }
  data.canManageAdminRoles = data.canManageStaffRoles;
  return data;
}

function hierarchyOrder(formData: FormData, back: string) {
  try { return parseHierarchyOrder(formData.get("hierarchyOrder")); }
  catch (error) { return fail(error instanceof Error ? error.message : "Invalid hierarchy position.", back); }
}

export async function createRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Role name is required.", "/admin/roles?new=1");
  const position = hierarchyOrder(formData, "/admin/roles?new=1");

  let createdId = 0;
  try {
    await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({ data: { name, ...flags(formData), ...permissions(formData), hierarchyOrder: position } });
      createdId = role.id;
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_CREATED", details: `Created employee role #${role.id} "${name}".` });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A role with that name already exists.", "/admin/roles?new=1");
    }
    throw error;
  }

  revalidatePath("/", "layout");
  redirect(`/admin/roles?role=${createdId}`);
}

export async function updateRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = `/admin/roles?role=${roleId}`;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fail("Role name is required.", back);
  const position = formData.has("hierarchyOrder") ? hierarchyOrder(formData, back) : undefined;

  try {
    await prisma.$transaction(async (tx) => {
      const data = { name, ...flags(formData), ...permissions(formData), ...(position !== undefined ? { hierarchyOrder: position } : {}) };
      const role = await tx.role.update({ where: { id: roleId }, data });
      await tx.user.updateMany({ where: { roleId, isSuperAdmin: false }, data: { isAdmin: APP_ADMIN_CAPABILITIES.some(key => role[key]), adminRoleId: null } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_UPDATED", details: `Updated employee role #${roleId} "${name}".` });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("A role with that name already exists.", back);
    }
    throw error;
  }

  revalidatePath("/", "layout");
  redirect(`${back}&saved=1`);
}

export async function assignStaffRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = `/admin/roles?role=${roleId}`;
  const userIds = [...new Set(formData.getAll("userIds").map(Number))];
  if (!userIds.length || userIds.some(id => !Number.isSafeInteger(id) || id <= 0)) fail("Select employees to assign.", back);
  await prisma.$transaction(async tx => {
    const role = await tx.role.findUnique({ where: { id: roleId } });
    if (!role) fail("Employee role not found.", back);
    const people = await tx.user.findMany({ where: { id: { in: userIds }, isActive: true, isSuspended: false, isSuperAdmin: false }, select: { id: true, roleId: true } });
    if (people.length !== userIds.length) fail("Select active employees; Super Admin accounts cannot be reassigned here.", back);
    await tx.user.updateMany({ where: { id: { in: userIds } }, data: { roleId, adminRoleId: null, isAdmin: APP_ADMIN_CAPABILITIES.some(key => role[key]), ...(role.isTopOfHierarchy ? { reportsToId: null } : {}) } });
    for (const person of people) await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "USER_UPDATED", targetUserId: person.id, details: `Employee role changed from #${person.roleId ?? "none"} to "${role.name}"; permissions inherited from employee role.` });
  }, { isolationLevel: "Serializable" });
  revalidatePath("/", "layout");
  redirect(`${back}&saved=1`);
}

export async function deleteRoleAction(formData: FormData) {
  const actor = await requireCapability("canManageStaffRoles");
  const roleId = Number(formData.get("roleId"));
  const back = `/admin/roles?role=${roleId}`;

  await prisma.$transaction(async tx => {
    const target = await tx.role.findUnique({ where: { id: roleId } });
    if (!target) fail("Employee role not found.", back);
    const [templates, historicalReviews, requests] = await Promise.all([
      tx.kpiTemplate.count({ where: { roleId } }), tx.weeklyScore.count({ where: { staffRoleIdAtTime: roleId } }), tx.resourceRequest.count({ where: { requiredStaffRoleId: roleId } }),
    ]);
    if (templates || historicalReviews || requests) fail("This role has template, review, or request history and cannot be deleted.", back);
    const count = await tx.user.count({ where: { roleId } });
    if (count) {
      const replacementId = Number(formData.get("replacementRoleId"));
      if (!Number.isSafeInteger(replacementId) || replacementId <= 0 || replacementId === roleId) fail("Choose a different existing employee role for employees before deleting.", back);
      const replacement = await tx.role.findUnique({ where: { id: replacementId } });
      if (!replacement) fail("Replacement employee role not found.", back);
      await tx.user.updateMany({ where: { roleId, isSuperAdmin: false }, data: { roleId: replacement.id, adminRoleId: null, isAdmin: APP_ADMIN_CAPABILITIES.some(key => replacement[key]), ...(replacement.isTopOfHierarchy ? { reportsToId: null } : {}) } });
      if (await tx.user.count({ where: { roleId } })) fail("A protected account still uses this role.", back);
    }
    await tx.role.delete({ where: { id: roleId } });
    await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "STAFF_ROLE_DELETED", details: `Deleted employee role "${target.name}"; reassigned ${count} employees.` });
  }, { isolationLevel: "Serializable" });

  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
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
  revalidatePath("/", "layout");
  redirect(back);
}
