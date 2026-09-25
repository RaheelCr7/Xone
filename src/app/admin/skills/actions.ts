"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireCapability, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { SkillCategory, ProficiencyLevel, SkillRequirementType } from "@/generated/prisma/client";
import { createSkill, updateSkill, addUserSkill, updateUserSkill, removeUserSkill, addRequestSkill } from "@/lib/resourceSkills";

function fail(message: string, path: string): never {
   redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function createSkillAction(formData: FormData) {
   const user = await requireUser();
   await requireCapability("canManageSkills");

   const code = String(formData.get("code") ?? "").trim().toUpperCase();
   const name = String(formData.get("name") ?? "").trim();
   const category = String(formData.get("category") ?? "OTHER") as SkillCategory;
   const description = String(formData.get("description") ?? "").trim() || null;

   if (!code || !name) fail("Code and name are required.", "/admin/skills");

   await createSkill({ code, name, category, description, createdBy: user.id });

   revalidatePath("/admin/skills");
   redirect("/admin/skills?created=1");
}

export async function updateSkillAction(formData: FormData) {
   const user = await requireUser();
   await requireCapability("canManageSkills");

   const skillId = Number(formData.get("skillId"));
   if (!skillId) fail("Skill ID is required.", "/admin/skills");

   const name = String(formData.get("name") ?? "").trim() || undefined;
   const category = String(formData.get("category") || undefined) as SkillCategory | undefined;
   const description = formData.get("description") ? String(formData.get("description")) : undefined;
   const active = formData.get("active") === "true";

   await updateSkill(skillId, { name, category: category ?? undefined, description, active }, user.id);

   revalidatePath("/admin/skills");
   redirect("/admin/skills?updated=1");
}

export async function addUserSkillAction(formData: FormData) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageResourceSkills");

   const targetUserId = Number(formData.get("userId"));
   const skillId = Number(formData.get("skillId"));
   const proficiencyLevel = String(formData.get("proficiencyLevel") ?? "INTERMEDIATE") as ProficiencyLevel;
   const yearsExperience = Number(formData.get("yearsExperience") ?? 0);
   const isPrimary = formData.get("isPrimary") === "true";
   const notes = String(formData.get("notes") ?? "").trim() || null;

   if (!targetUserId || !skillId) fail("Missing required fields.", `/resources/${targetUserId}`);
   if (!canManage && user.id !== targetUserId) fail("Not authorized.", `/resources/${targetUserId}`);

   if (yearsExperience < 0 || yearsExperience > 60) fail("Invalid years of experience.", `/resources/${targetUserId}`);

   await addUserSkill({
      userId: targetUserId,
      skillId,
      proficiencyLevel,
      yearsExperience,
      isPrimary,
      notes,
      addedByUserId: user.id,
   });

   revalidatePath(`/resources/${targetUserId}`);
   redirect(`/resources/${targetUserId}?skillAdded=1`);
}

export async function updateUserSkillAction(formData: FormData) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageResourceSkills");

   const userSkillId = Number(formData.get("userSkillId"));
   if (!userSkillId) fail("User skill ID is required.", "/resources");

   const target = await prisma.userSkill.findUnique({ where: { id: userSkillId }, select: { userId: true } });
   if (!target) fail("Skill not found.", "/resources");
   if (!canManage && user.id !== target.userId) fail("Not authorized.", `/resources/${target.userId}`);

   const proficiencyLevel = String(formData.get("proficiencyLevel") || undefined) as ProficiencyLevel | undefined;
   const yearsExperience = Number(formData.get("yearsExperience") ?? 0);
   const isPrimary = formData.get("isPrimary") === "true";
   const notes = formData.get("notes") ? String(formData.get("notes")) : undefined;

   if (yearsExperience < 0 || yearsExperience > 60) fail("Invalid years of experience.", `/resources/${target.userId}`);

   await updateUserSkill(userSkillId, { proficiencyLevel, yearsExperience, isPrimary, notes }, user.id);

   revalidatePath(`/resources/${target.userId}`);
   redirect(`/resources/${target.userId}?skillUpdated=1`);
}

export async function removeUserSkillAction(formData: FormData) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageResourceSkills");

   const userSkillId = Number(formData.get("userSkillId"));
   if (!userSkillId) fail("User skill ID is required.", "/resources");

   const target = await prisma.userSkill.findUnique({ where: { id: userSkillId }, select: { userId: true } });
   if (!target) fail("Skill not found.", "/resources");
   if (!canManage && user.id !== target.userId) fail("Not authorized.", `/resources/${target.userId}`);

   await removeUserSkill(userSkillId, user.id);

   revalidatePath(`/resources/${target.userId}`);
   redirect(`/resources/${target.userId}?skillRemoved=1`);
}

export async function addRequestSkillAction(formData: FormData) {
   await requireCapability("canManageRequests");

   const resourceRequestId = Number(formData.get("resourceRequestId"));
   const skillId = Number(formData.get("skillId"));
   const minimumProficiency = String(formData.get("minimumProficiency") ?? "INTERMEDIATE") as ProficiencyLevel;
   const minimumYearsExperience = Number(formData.get("minimumYearsExperience") ?? 0);
   const requirementType = String(formData.get("requirementType") ?? "REQUIRED") as SkillRequirementType;
   const weight = Number(formData.get("weight") ?? 1.0);

   if (!resourceRequestId || !skillId) fail("Missing required fields.", `/admin/resource-demand/${resourceRequestId}`);

   await addRequestSkill({
      resourceRequestId,
      skillId,
      minimumProficiency,
      minimumYearsExperience,
      requirementType,
      weight,
   });

   revalidatePath(`/admin/resource-demand/${resourceRequestId}`);
   redirect(`/admin/resource-demand/${resourceRequestId}?skillAdded=1`);
}
