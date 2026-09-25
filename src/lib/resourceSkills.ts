import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import type { Skill, UserSkill, ResourceRequestSkill, ProficiencyLevel, SkillCategory } from "@/generated/prisma/client";

export type { Skill, UserSkill, ResourceRequestSkill, ProficiencyLevel, SkillCategory };

export const SKILL_CATEGORY_LABEL: Record<SkillCategory, string> = {
   PROGRAMMING_LANGUAGE: "Programming Language",
   FRAMEWORK: "Framework",
   DATABASE: "Database",
   CLOUD: "Cloud",
   PRODUCT: "Product",
   DOMAIN: "Domain",
   METHODOLOGY: "Methodology",
   TOOL: "Tool",
   FUNCTIONAL: "Functional",
   MANAGEMENT: "Management",
   OTHER: "Other",
};

// ─── Skill Catalog ───

export async function getAllSkills(includeInactive = false): Promise<Skill[]> {
   return prisma.skill.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
   });
}

export async function createSkill(data: {
   code: string;
   name: string;
   category: SkillCategory;
   description?: string | null;
   createdBy?: number | null;
}): Promise<Skill> {
   const existing = await prisma.skill.findFirst({
      where: { OR: [{ code: data.code }, { name: data.name }] },
   });
   if (existing) {
      throw new Error(`Skill with code "${data.code}" or name "${data.name}" already exists.`);
   }

   const skill = await prisma.$transaction(async (tx) => {
      const created = await tx.skill.create({ data: {
         code: data.code,
         name: data.name,
         category: data.category,
         description: data.description ?? null,
         active: true,
         createdBy: data.createdBy ?? null,
         updatedBy: data.createdBy ?? null,
      } });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.createdBy ?? null,
      action: "SKILL_CREATED",
      details: `Created skill "${data.name}" (${data.code}) in category ${data.category}.`,
      });
      return created;
   });

   return skill;
}

export async function updateSkill(
   skillId: number,
   data: Partial<{ name: string; category: SkillCategory; description: string | null; active: boolean }>,
   updatedBy?: number | null,
): Promise<Skill> {
   const skill = await prisma.$transaction(async (tx) => {
      const updated = await tx.skill.update({ where: { id: skillId }, data: { ...data, updatedBy: updatedBy ?? null } });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: updatedBy ?? null,
      action: data.active === false ? "SKILL_DEACTIVATED" : "SKILL_UPDATED",
      details: `Skill "${updated.name}" (${updated.code}) updated.`,
      });
      return updated;
   });

   return skill;
}

// ─── User Skills ───

export async function getUserSkills(userId: number) {
   return prisma.userSkill.findMany({
      where: { userId },
      include: { skill: { select: { id: true, name: true, code: true, category: true } } },
      orderBy: [{ isPrimary: "desc" }, { proficiencyLevel: "desc" }, { skill: { name: "asc" } }],
   });
}

export async function addUserSkill(data: {
   userId: number;
   skillId: number;
   proficiencyLevel: ProficiencyLevel;
   yearsExperience?: number;
   isPrimary?: boolean;
   lastUsedDate?: Date | null;
   notes?: string | null;
   addedByUserId?: number | null;
}): Promise<UserSkill> {
   const existing = await prisma.userSkill.findUnique({
      where: { userId_skillId: { userId: data.userId, skillId: data.skillId } },
   });
   if (existing) {
      throw new Error("User already has this skill.");
   }

   const userSkill = await prisma.$transaction(async (tx) => {
      const created = await tx.userSkill.create({ data: {
         userId: data.userId,
         skillId: data.skillId,
         proficiencyLevel: data.proficiencyLevel,
         yearsExperience: data.yearsExperience ?? 0,
         isPrimary: data.isPrimary ?? false,
         lastUsedDate: data.lastUsedDate ?? null,
         notes: data.notes ?? null,
      } });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.addedByUserId ?? null,
      action: "USER_SKILL_ADDED",
      targetUserId: data.userId,
      details: `Added skill ${data.skillId} at ${data.proficiencyLevel} for user ${data.userId}.`,
      });
      return created;
   });

   return userSkill;
}

export async function updateUserSkill(
   userSkillId: number,
   data: Partial<{
      proficiencyLevel: ProficiencyLevel;
      yearsExperience: number;
      isPrimary: boolean;
      lastUsedDate: Date | null;
      notes: string | null;
   }>,
   updatedByUserId?: number | null,
): Promise<UserSkill> {
   const userSkill = await prisma.$transaction(async (tx) => {
      const updated = await tx.userSkill.update({ where: { id: userSkillId }, data });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: updatedByUserId ?? null,
      action: "USER_SKILL_UPDATED",
      targetUserId: updated.userId,
      details: `Updated user skill ${userSkillId}.`,
      });
      return updated;
   });

   return userSkill;
}

export async function removeUserSkill(userSkillId: number, removedByUserId?: number | null): Promise<void> {
   await prisma.$transaction(async (tx) => {
      const userSkill = await tx.userSkill.delete({ where: { id: userSkillId } });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: removedByUserId ?? null,
      action: "USER_SKILL_REMOVED",
      targetUserId: userSkill.userId,
      details: `Removed skill ${userSkill.skillId} from user ${userSkill.userId}.`,
      });
   });
}

// ─── Request Skills ───

export async function getRequestSkills(requestId: number) {
   return prisma.resourceRequestSkill.findMany({
      where: { resourceRequestId: requestId },
      include: { skill: { select: { id: true, name: true, code: true, category: true } } },
      orderBy: [{ requirementType: "asc" }, { weight: "desc" }],
   });
}

export async function addRequestSkill(data: {
   resourceRequestId: number;
   skillId: number;
   minimumProficiency: ProficiencyLevel;
   minimumYearsExperience?: number;
   requirementType: "REQUIRED" | "PREFERRED";
   weight?: number;
}): Promise<ResourceRequestSkill> {
   const existing = await prisma.resourceRequestSkill.findUnique({
      where: { resourceRequestId_skillId: { resourceRequestId: data.resourceRequestId, skillId: data.skillId } },
   });
   if (existing) {
      throw new Error("Skill already added to this request.");
   }

   const skill = await prisma.$transaction(async (tx) => {
      const created = await tx.resourceRequestSkill.create({ data: {
         resourceRequestId: data.resourceRequestId,
         skillId: data.skillId,
         minimumProficiency: data.minimumProficiency,
         minimumYearsExperience: data.minimumYearsExperience ?? 0,
         requirementType: data.requirementType,
         weight: data.weight ?? 1.0,
      } });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: null,
      action: "REQUEST_SKILL_ADDED",
      details: `Added ${data.requirementType} skill ${data.skillId} to request ${data.resourceRequestId}.`,
      });
      return created;
   });

   return skill;
}

export async function removeRequestSkill(
   requestSkillId: number,
   removedByUserId?: number | null,
): Promise<void> {
   await prisma.$transaction(async (tx) => {
      await tx.resourceRequestSkill.delete({ where: { id: requestSkillId } });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: removedByUserId ?? null,
      action: "REQUEST_SKILL_REMOVED",
      details: `Removed request skill ${requestSkillId}.`,
      });
   });
}
