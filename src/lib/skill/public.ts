/**
 * Skill Public Service Contract
 * © 2026 Xpert Digital — XD Resource Portal public API for the Skill domain.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Skill Public Service Contract
 *
 * Skills are a shared capability used by multiple modules.
 * This is the authorized public interface for skill data.
 *
 * Module: SKILL (Shared Capability)
 * Owner: Shared / Resource Management
 * Consumers: Resource Management, HR, Engineering, AI, Future Modules
 */

import "server-only";
import type { UserWithRole } from "@/lib/auth";
import { canViewResourceUser, getResourceScope } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

// ─── Public Types ───

export interface UserSkillView {
   skillId: number;
   skillName: string;
   skillCode: string;
   category: string;
   proficiencyLevel: string;
   yearsExperience: number;
   isPrimary: boolean;
}

export interface SkillSummary {
   skillId: number;
   skillName: string;
   category: string;
   totalResources: number;
   expertCount: number;
   advancedCount: number;
}

// ─── Public Functions ───

/**
 * Get skills for a user.
 * Used by: Resource 360, AI, HR, Engineering
 */
export async function getUserSkills(userId: number): Promise<UserSkillView[]> {
   const userSkills = await prisma.userSkill.findMany({
      where: { userId },
      include: { skill: { select: { id: true, name: true, code: true, category: true } } },
      orderBy: [{ isPrimary: "desc" }, { proficiencyLevel: "desc" }],
   });

   return userSkills.map((us) => ({
      skillId: us.skillId,
      skillName: us.skill.name,
      skillCode: us.skill.code,
      category: us.skill.category,
      proficiencyLevel: us.proficiencyLevel,
      yearsExperience: us.yearsExperience,
      isPrimary: us.isPrimary,
   }));
}

/** Actor-authorized boundary for callers that received a user-supplied ID. */
export async function getAuthorizedUserSkills(actor: UserWithRole, userId: number): Promise<UserSkillView[]> {
   if (!(await canViewResourceUser(actor, userId))) return [];
   return getUserSkills(userId);
}

export async function getAuthorizedUserSkillsBatch(actor: UserWithRole, requestedUserIds: number[]): Promise<Map<number, UserSkillView[]>> {
   const uniqueIds = [...new Set(requestedUserIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   if (uniqueIds.length > 2_000) throw new Error("Skill batch exceeds 2,000 users.");
   const allowed = new Set(await getResourceScope(actor));
   const userIds = uniqueIds.filter((id) => allowed.has(id));
   const result = new Map<number, UserSkillView[]>(userIds.map((id) => [id, []]));
   if (userIds.length === 0) return result;
   const rows = await prisma.userSkill.findMany({
      where: { userId: { in: userIds } },
      include: { skill: { select: { id: true, name: true, code: true, category: true } } },
      orderBy: [{ isPrimary: "desc" }, { proficiencyLevel: "desc" }],
   });
   for (const row of rows) {
      result.get(row.userId)?.push({
         skillId: row.skillId, skillName: row.skill.name, skillCode: row.skill.code,
         category: row.skill.category, proficiencyLevel: row.proficiencyLevel,
         yearsExperience: row.yearsExperience, isPrimary: row.isPrimary,
      });
   }
   return result;
}

/**
 * Search users by skill.
 * Used by: Resource Management, AI, HR, Engineering
 */
export async function searchUsersBySkill(params: {
   skillId?: number;
   skillName?: string;
   minProficiency?: string;
   availableOnly?: boolean;
}): Promise<{ userId: number; fullName: string; proficiencyLevel: string }[]> {
   const skillIds: number[] = [];

   if (params.skillId) {
      skillIds.push(params.skillId);
   } else if (params.skillName) {
      const skills = await prisma.skill.findMany({
         where: { name: { contains: params.skillName } },
         select: { id: true },
      });
      skillIds.push(...skills.map((s) => s.id));
   }

   if (skillIds.length === 0) return [];

   const proficiencyRank: Record<string, number> = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3, EXPERT: 4 };
   const minRank = params.minProficiency ? proficiencyRank[params.minProficiency] || 0 : 0;

   const userSkills = await prisma.userSkill.findMany({
      where: {
         skillId: { in: skillIds },
         ...(minRank > 0 ? { proficiencyLevel: { in: Object.entries(proficiencyRank).filter(([, v]) => v >= minRank).map(([k]) => k) as any } } : {}),
      },
      include: { user: { select: { id: true, fullName: true, isActive: true } } },
   });

   return userSkills
      .filter((us) => us.user.isActive)
      .map((us) => ({
         userId: us.user.id,
         fullName: us.user.fullName,
         proficiencyLevel: us.proficiencyLevel,
      }));
}

/**
 * Get skill summary statistics.
 * Used by: AI, Insights, Skills Matrix
 */
export async function getSkillSummary(): Promise<SkillSummary[]> {
   const skills = await prisma.skill.findMany({
      where: { active: true },
      include: {
         userSkills: { include: { user: { select: { isActive: true } } } },
      },
   });

   return skills.map((skill) => {
      const activeSkills = skill.userSkills.filter((us) => us.user.isActive);
      return {
         skillId: skill.id,
         skillName: skill.name,
         category: skill.category,
         totalResources: activeSkills.length,
         expertCount: activeSkills.filter((us) => us.proficiencyLevel === "EXPERT").length,
         advancedCount: activeSkills.filter((us) => us.proficiencyLevel === "ADVANCED").length,
      };
   });
}
