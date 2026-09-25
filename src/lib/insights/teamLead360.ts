/**
 * Team Lead 360 Composition Service
 *
 * Composes data from Resource, Performance, Skill, and Project public contracts
 * into a unified Team Lead operational view.
 *
 * ARCHITECTURE: This is a COMPOSITION layer. It does NOT own business logic.
 * All data comes from authoritative module public services.
 */

import "server-only";
import { prisma } from "@/lib/prisma";
import { getTeamsLedByUser } from "@/lib/resourceTeams";
import { getAuthorizedPerformanceSummaries, getPendingPerformanceReviews } from "@/lib/performance/public";
import { getAuthorizedUserSkillsBatch } from "@/lib/skill/public";
import type { UserWithRole } from "@/lib/auth";
import { hasCapability } from "@/lib/auth";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { available, compositionStatus } from "@/lib/insights/availability";
import { getLeaveOverlay, type LeaveOverlay } from "@/lib/leave/resourceOverlay";

export interface TeamMemberSummary {
   userId: number;
   fullName: string;
   roleName: string | null;
   departmentName: string | null;
   totalAllocation: number;
   teamAllocation: number;
   availableCapacity: number;
   allocationStatus: string;
   currentProjects: { name: string; allocation: number }[];
   upcomingRelease: { projectName: string; date: Date } | null;
   kpiScore: number | null;
   kpiTrend: string | null;
   kpiWarningStatus: string | null;
   primarySkills: string[];
   attentionFlags: string[];
   /** F3 overlay (visibility only for the Team Lead). */
   leave: LeaveOverlay;
}

export interface TeamLead360Summary {
   teamSize: number;
   fullyAllocated: number;
   partiallyAvailable: number;
   bench: number;
   overallocated: number;
   upcomingReleases: number;
   openRequests: number;
   criticalRequests: number;
   teamKpiAverage: number | null;
   onTrackCount: number | null;
   cautionCount: number | null;
   reviewTriggeredCount: number | null;
   pendingReviews: number | null;
   members: TeamMemberSummary[];
}

export interface AttentionItem {
   severity: "CRITICAL" | "WARNING" | "INFO";
   category: "RESOURCE" | "PERFORMANCE" | "DEMAND";
   message: string;
   userId?: number;
   link?: string;
}

/**
 * Get Team Lead 360 summary for a team lead.
 */
export async function getTeamLead360(user: UserWithRole): Promise<{
   status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
   availability: Record<"resource" | "performance" | "skills", { status: "AVAILABLE" } | { status: "UNAVAILABLE"; reason: string }>;
   summary: TeamLead360Summary;
   attentionItems: AttentionItem[];
}> {
   // Get teams led by this user
   const teams = await getTeamsLedByUser(user.id);

   // Get all members across all teams
   const teamIds = teams.map((t) => t.id);
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: { projectTeamId: { in: teamIds }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED", "PLANNED"] } },
      include: { user: { include: { role: true, department: true } }, project: { select: { id: true, name: true } }, projectTeam: { select: { id: true } } },
   });

   // Deduplicate users
   const userIds = [...new Set(assignments.map((a) => a.userId))];
   const organizationAssignments = await prisma.projectResourceAssignment.findMany({
      where: { userId: { in: userIds } },
      include: { project: { select: { id: true, name: true } }, projectTeam: { select: { id: true } } },
   });
   const effectiveDate = new Date();

   // Load data from public contracts concurrently
   const canSeePerformance = hasCapability(user, "canViewPerformanceDetail");
   const [performanceResult, skillsResult] = await Promise.all([
      canSeePerformance ? available(async () => {
         const [summaries, pendingReviews] = await Promise.all([getAuthorizedPerformanceSummaries(user, userIds), getPendingPerformanceReviews(user.id)]);
         return { summaries, pendingReviews };
      }, "Performance data could not be loaded.") : Promise.resolve({ status: "UNAVAILABLE" as const, reason: "Performance access is not enabled." }),
      available(() => getAuthorizedUserSkillsBatch(user, userIds), "Skills could not be loaded."),
   ]);
   const performanceData = performanceResult.status === "AVAILABLE" ? performanceResult.data.summaries : new Map();
   const skillsByUser: Awaited<ReturnType<typeof getAuthorizedUserSkillsBatch>> = skillsResult.status === "AVAILABLE" ? skillsResult.data : new Map();
   const leaveOverlay = await getLeaveOverlay(userIds).catch(() => new Map<number, LeaveOverlay>());
   const assignmentUserById = new Map(assignments.map((assignment) => [assignment.userId, assignment.user]));

   // Build member summaries
   const members: TeamMemberSummary[] = [];
   let fullyAllocated = 0;
   let partiallyAvailable = 0;
   let benchCount = 0;
   let overallocated = 0;
   let totalKpi = 0;
   let kpiCount = 0;
   let onTrackCount = 0;
   let cautionCount = 0;
   let reviewTriggeredCount = 0;

   for (const userId of userIds) {
      const userAssignments = assignments.filter((a) => a.userId === userId).filter((a) => isAssignmentEffective(a, effectiveDate));
      const organizationUserAssignments = organizationAssignments.filter((a) => a.userId === userId).filter((a) => isAssignmentEffective(a, effectiveDate));
      const teamAllocation = userAssignments.reduce((sum, a) => sum + a.allocationPercentage, 0);
      const totalAllocation = organizationUserAssignments.reduce((sum, a) => sum + a.allocationPercentage, 0);
      const allocationStatus = totalAllocation === 0 ? "BENCH" : totalAllocation < 100 ? "PARTIALLY_AVAILABLE" : totalAllocation === 100 ? "FULLY_ALLOCATED" : "OVERALLOCATED";

      if (allocationStatus === "FULLY_ALLOCATED") fullyAllocated++;
      else if (allocationStatus === "PARTIALLY_AVAILABLE") partiallyAvailable++;
      else if (allocationStatus === "BENCH") benchCount++;
      else overallocated++;

      const perf = performanceData.get(userId);
      const warning = perf?.warningStatus ?? null;

      if (perf?.currentScore !== null && perf?.currentScore !== undefined) {
         totalKpi += perf.currentScore;
         kpiCount++;
      }
      if (warning === "ON_TRACK") onTrackCount++;
      else if (warning === "CAUTION") cautionCount++;
      else if (warning === "REVIEW_TRIGGERED") reviewTriggeredCount++;

      const currentProjects = userAssignments.map((a) => ({ name: a.project.name, allocation: a.allocationPercentage }));
      const upcomingRelease = organizationUserAssignments
         .filter((a) => a.plannedReleaseDate && a.plannedReleaseDate > effectiveDate)
         .sort((a, b) => (a.plannedReleaseDate!.getTime() - b.plannedReleaseDate!.getTime()))[0];

      const userSkills = (skillsByUser.get(userId) ?? []).filter((skill) => skill.isPrimary);
      const resourceUser = assignmentUserById.get(userId);

      const attentionFlags: string[] = [];
      if (totalAllocation > 100) attentionFlags.push("Overallocated");
      if (warning === "REVIEW_TRIGGERED") attentionFlags.push("Review Triggered");
      if (warning === "CAUTION") attentionFlags.push("Performance Caution");

      members.push({
         userId,
         fullName: resourceUser?.fullName ?? perf?.fullName ?? `User ${userId}`,
         roleName: resourceUser?.role?.name ?? null,
         departmentName: resourceUser?.department?.name ?? null,
         totalAllocation,
         teamAllocation,
         availableCapacity: Math.max(0, 100 - totalAllocation),
         allocationStatus,
         currentProjects,
         upcomingRelease: upcomingRelease ? { projectName: upcomingRelease.project.name, date: upcomingRelease.plannedReleaseDate! } : null,
         kpiScore: perf?.currentScore ?? null,
         kpiTrend: perf?.trend ?? null,
         kpiWarningStatus: warning,
         primarySkills: userSkills.map((us) => us.skillName),
         attentionFlags,
         leave: leaveOverlay.get(userId) ?? { status: "AVAILABLE", upcoming: null },
      });
   }

   // Count open requests for teams
   const openRequests = await prisma.resourceRequest.count({
      where: {
         projectTeamId: { in: teamIds },
         status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] },
      },
   });
   const criticalRequests = await prisma.resourceRequest.count({
      where: { projectTeamId: { in: teamIds }, priority: "CRITICAL", status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] } },
   });

   const upcomingReleases = await prisma.projectResourceAssignment.count({
      where: { projectTeamId: { in: teamIds }, status: "RELEASE_SCHEDULED", plannedReleaseDate: { gt: effectiveDate } },
   });

   // Build attention items
   const attentionItems: AttentionItem[] = [];

   for (const member of members) {
      if (member.allocationStatus === "OVERALLOCATED") {
         attentionItems.push({ severity: "WARNING", category: "RESOURCE", message: `${member.fullName} is overallocated at ${member.totalAllocation}%`, userId: member.userId });
      }
      if (member.kpiWarningStatus === "REVIEW_TRIGGERED") {
         attentionItems.push({ severity: "CRITICAL", category: "PERFORMANCE", message: `${member.fullName} has Review Triggered`, userId: member.userId });
      }
      if (member.kpiWarningStatus === "CAUTION") {
         attentionItems.push({ severity: "WARNING", category: "PERFORMANCE", message: `${member.fullName} is in Caution status`, userId: member.userId });
      }
      if (member.upcomingRelease && member.availableCapacity === 100) {
         attentionItems.push({ severity: "INFO", category: "RESOURCE", message: `${member.fullName} releases on ${member.upcomingRelease.date.toLocaleDateString()} with no next assignment`, userId: member.userId });
      }
   }

   if (criticalRequests > 0) {
      attentionItems.push({ severity: "CRITICAL", category: "DEMAND", message: `${criticalRequests} critical resource request${criticalRequests > 1 ? "s" : ""} open` });
   }

   return {
      status: compositionStatus([{ status: "AVAILABLE", data: true }, performanceResult, skillsResult]),
      availability: {
         resource: { status: "AVAILABLE" },
         performance: performanceResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : performanceResult,
         skills: skillsResult.status === "AVAILABLE" ? { status: "AVAILABLE" } : skillsResult,
      },
      summary: {
         teamSize: userIds.length,
         fullyAllocated,
         partiallyAvailable,
         bench: benchCount,
         overallocated,
         upcomingReleases,
         openRequests,
         criticalRequests,
         teamKpiAverage: kpiCount > 0 ? Math.round(totalKpi / kpiCount) : null,
         onTrackCount: performanceResult.status === "AVAILABLE" ? onTrackCount : null,
         cautionCount: performanceResult.status === "AVAILABLE" ? cautionCount : null,
         reviewTriggeredCount: performanceResult.status === "AVAILABLE" ? reviewTriggeredCount : null,
         pendingReviews: performanceResult.status === "AVAILABLE" ? performanceResult.data.pendingReviews : null,
         members,
      },
      attentionItems,
   };
}
