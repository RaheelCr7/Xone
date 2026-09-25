import "server-only";
import { prisma } from "@/lib/prisma";
import { assessCandidate, type CandidateAssessment } from "@/lib/resourceCapacity";
import { evaluateSkillMatch, calculateCandidateScore, type MatchSummary, type SkillRequirement, type UserSkillEntry } from "@/lib/resourceSkillMatch";
import type { ProficiencyLevel } from "@/generated/prisma/client";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { listApprovedLeave } from "@/lib/leave/availability";
import { formatLeaveRange, type LeavePortionValue } from "@/lib/leave/leaveRules";

export type { MatchSummary, CandidateAssessment };
export { evaluateSkillMatch, calculateCandidateScore };

export interface ScoredCandidate {
   userId: number;
   fullName: string;
   roleName: string | null;
   roleMatches: boolean;
   skillMatch: MatchSummary;
   availability: CandidateAssessment;
   score: {
      overall: number;
      skill: number;
      availability: number;
      role: number;
      explanation: string[];
   };
   warningStatus: string | null;
   /** F3: approved leave inside the requested window. Informational only; it does not change the score. */
   leaveConflicts: { startDate: Date; endDate: Date; startPortion: LeavePortionValue; endPortion: LeavePortionValue; label: string }[];
}

export async function scoreCandidatesForRequest(requestId: number): Promise<ScoredCandidate[]> {
   const request = await prisma.resourceRequest.findUnique({
      where: { id: requestId },
      include: {
         requiredSkills: { include: { skill: true } },
         project: { select: { id: true } },
      },
   });

   if (!request) return [];

   const requirements: SkillRequirement[] = request.requiredSkills.map((rs) => ({
      skillId: rs.skillId,
      skillName: rs.skill.name,
      minimumProficiency: rs.minimumProficiency as unknown as SkillRequirement["minimumProficiency"],
      minimumYearsExperience: rs.minimumYearsExperience,
      requirementType: rs.requirementType as unknown as "REQUIRED" | "PREFERRED",
      weight: rs.weight,
   }));

   // Find candidate users — match by staff role if specified
   const candidateUsers = await prisma.user.findMany({
      where: {
         isActive: true,
         ...(request.requiredStaffRoleId ? { roleId: request.requiredStaffRoleId } : {}),
      },
      select: {
         id: true,
         fullName: true,
         role: { select: { id: true, name: true } },
         roleId: true,
         skills: {
            include: { skill: { select: { id: true } } },
         },
         projectAssignments: {
            where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
         },
      },
      orderBy: { fullName: "asc" },
   });

   const leave = await listApprovedLeave(candidateUsers.map((user) => user.id), request.requiredFromDate, request.requiredUntilDate);

   const scored: ScoredCandidate[] = candidateUsers.map((user) => {
      const roleMatches = request.requiredStaffRoleId ? user.roleId === request.requiredStaffRoleId : true;

      const userSkills: UserSkillEntry[] = user.skills.map((us) => ({
         skillId: us.skillId,
         proficiencyLevel: us.proficiencyLevel as unknown as UserSkillEntry["proficiencyLevel"],
         yearsExperience: us.yearsExperience,
      }));

      const skillMatch = evaluateSkillMatch(userSkills, requirements);

      const availability = assessCandidate(
         user.projectAssignments.map((a) => ({
            allocationPercentage: a.allocationPercentage,
            startDate: a.startDate,
            plannedReleaseDate: a.plannedReleaseDate,
            actualReleaseDate: a.actualReleaseDate,
            status: a.status,
         })),
         request.requiredFromDate,
         request.requiredUntilDate,
         request.allocationPercentage,
      );

      const availabilityPercentage = availability.availableCapacity;

      const score = calculateCandidateScore({
         skillMatchPercentage: skillMatch.skillMatchPercentage,
         availabilityPercentage,
         roleMatches,
         meetsAllRequiredSkills: skillMatch.meetsAllRequired,
      });

      return {
         userId: user.id,
         fullName: user.fullName,
         roleName: user.role?.name ?? null,
         roleMatches,
         skillMatch,
         availability,
         score,
         warningStatus: null,
         leaveConflicts: leave.filter((span) => span.userId === user.id).map((span) => ({
            startDate: span.startDate, endDate: span.endDate, startPortion: span.startPortion, endPortion: span.endPortion, label: formatLeaveRange(span),
         })),
      };
   });

   // Sort by overall score descending
   scored.sort((a, b) => b.score.overall - a.score.overall);

   return scored;
}

export async function searchResources(filters: {
   name?: string;
   departmentId?: number;
   roleId?: number;
   skillId?: number;
   minProficiency?: string;
   minExperience?: number;
   projectId?: number;
   availableOnly?: boolean;
}) {
   const users = await prisma.user.findMany({
      where: {
         isActive: true,
         ...(filters.name ? { fullName: { contains: filters.name } } : {}),
         ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
         ...(filters.roleId ? { roleId: filters.roleId } : {}),
         ...(filters.skillId
            ? { skills: { some: { skillId: filters.skillId, ...(filters.minProficiency ? { proficiencyLevel: filters.minProficiency as ProficiencyLevel } : {}) } } }
            : {}),
      },
      select: {
         id: true,
         fullName: true,
         role: { select: { name: true } },
         department: { select: { name: true } },
         skills: {
            include: { skill: { select: { id: true, name: true, category: true } } },
            orderBy: { proficiencyLevel: "desc" },
         },
         projectAssignments: {
            where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
            include: { project: { select: { id: true, name: true } } },
         },
      },
      orderBy: { fullName: "asc" },
      take: 50,
   });

   const today = new Date();
   today.setHours(0, 0, 0, 0);

   return users.map((user) => {
      const totalAllocation = user.projectAssignments
         .filter((a) => isAssignmentEffective(a, today))
         .reduce((sum, a) => sum + a.allocationPercentage, 0);

      return {
         id: user.id,
         fullName: user.fullName,
         roleName: user.role?.name ?? null,
         departmentName: user.department?.name ?? null,
         skills: user.skills,
         currentAllocation: totalAllocation,
         availableCapacity: Math.max(0, 100 - totalAllocation),
         currentProjects: user.projectAssignments,
      };
   });
}

export async function getSkillsMatrix() {
   const skills = await prisma.skill.findMany({
      where: { active: true },
      select: { id: true, name: true, code: true, category: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      take: 50,
   });

   const users = await prisma.user.findMany({
      where: { isActive: true },
      select: {
         id: true,
         fullName: true,
         role: { select: { name: true } },
         department: { select: { name: true } },
         skills: {
            include: { skill: { select: { id: true } } },
         },
      },
      orderBy: { fullName: "asc" },
   });

   return {
      skills,
      users: users.map((u) => ({
         id: u.id,
         fullName: u.fullName,
         roleName: u.role?.name ?? null,
         departmentName: u.department?.name ?? null,
         skillMap: new Map(u.skills.map((us) => [us.skillId, us])),
      })),
   };
}

export async function getSkillCoverageAnalytics() {
   const skills = await prisma.skill.findMany({
      where: { active: true },
      include: {
         userSkills: {
            include: { user: { select: { isActive: true } } },
         },
      },
      orderBy: { name: "asc" },
   });

   return skills.map((skill) => {
      const activeUserSkills = skill.userSkills.filter((us) => us.user.isActive);
      const byProficiency = {
         BEGINNER: 0,
         INTERMEDIATE: 0,
         ADVANCED: 0,
         EXPERT: 0,
      };
      for (const us of activeUserSkills) {
         byProficiency[us.proficiencyLevel as keyof typeof byProficiency]++;
      }
      const advancedOrExpert = byProficiency.ADVANCED + byProficiency.EXPERT;
      const isScarce = advancedOrExpert <= 2;

      return {
         skillId: skill.id,
         skillName: skill.name,
         category: skill.category,
         totalResources: activeUserSkills.length,
         byProficiency,
         advancedOrExpert,
         isScarce,
      };
   });
}

export async function getDemandSkillGaps() {
   const openRequests = await prisma.resourceRequest.findMany({
      where: { status: { notIn: ["REJECTED", "CANCELLED", "FULFILLED"] } },
      include: {
         requiredSkills: {
            include: { skill: { select: { id: true, name: true } } },
            where: { requirementType: "REQUIRED" },
         },
         _count: { select: { assignments: true } },
      },
   });

   const gapMap = new Map<number, { skillName: string; totalRequested: number; totalFulfilled: number }>();

   for (const req of openRequests) {
      const fulfilled = req._count.assignments;
      const remaining = Math.max(0, req.numberOfResources - fulfilled);

      for (const rs of req.requiredSkills) {
         const existing = gapMap.get(rs.skillId) ?? { skillName: rs.skill.name, totalRequested: 0, totalFulfilled: 0 };
         existing.totalRequested += remaining;
         gapMap.set(rs.skillId, existing);
      }
   }

   return Array.from(gapMap.entries())
      .map(([skillId, data]) => ({
         skillId,
         ...data,
         gap: data.totalRequested - data.totalFulfilled,
      }))
      .filter((g) => g.gap > 0)
      .sort((a, b) => b.gap - a.gap);
}
