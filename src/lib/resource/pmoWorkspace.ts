import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { getAccessibleProjectIds } from "@/lib/projectScope";
import { getResourceTimeOffContext } from "@/lib/resource/resourceTimeOff";
import { loadHolidaySet, workingWeekdays } from "@/lib/leave/leaveBalances";
import { addCalendarDays, daysBetween, formatCalendarDay, localCalendarDay, parseCalendarDay } from "@/lib/leave/leaveRules";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { requiresProject } from "@/lib/projectRequirement";
import { canViewRequestDetail } from "@/lib/requestVisibility";
import { assignmentContribution, leaveFractionOnDay, timelineWorkingOffsets } from "@/lib/timelineContribution";
import type { PmoData, PmoPeriod } from "@/lib/pmoPlanning";

export function canViewPmo(actor: UserWithRole): boolean {
   return hasCapability(actor, "canViewResources") || hasCapability(actor, "canViewAllResources");
}

export async function pmoProjectScope(actor: UserWithRole): Promise<number[] | null> {
   return getAccessibleProjectIds(actor, { hasOrgWideDefault: hasCapability(actor, "canViewAllResources"), includePM: true });
}

/** Read-only composition; every query is actor scoped, and client data has no private leave or identity fields. */
export async function getPmoWorkspace(actor: UserWithRole, period: PmoPeriod): Promise<PmoData> {
   if (!canViewPmo(actor)) throw new Error("Resource access is required.");
   const [userIds, projectIds] = await Promise.all([getResourceScope(actor), pmoProjectScope(actor)]);
   const from = parseCalendarDay(period.from), to = parseCalendarDay(period.to);
   const now = new Date();
   const today = formatCalendarDay(localCalendarDay(now));
   const [users, projects, holidays, timeOff] = await Promise.all([
      withAutomaticRelations(prisma.user.findMany({
         where: { id: { in: userIds }, isActive: true, isSuperAdmin: false, isSuspended: false },
         select: { id: true, fullName: true, jobTitle: true,
            department: { select: { kind: true, name: true, unitId: true, unit: { select: { name: true } } } },
            skills: { select: { skill: { select: { name: true, active: true } } } },
            projectAssignments: { where: { status: { not: "CANCELLED" } }, select: {
               id: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true,
               project: { select: { name: true } }, teamLead: { select: { fullName: true } },
            } },
         }, orderBy: { fullName: "asc" },
      })),
      withAutomaticRelations(prisma.project.findMany({ where: projectIds === null ? {} : { id: { in: projectIds } }, select: {
         id: true, name: true, projectCode: true, status: true, unitId: true, unit: { select: { name: true } },
         developmentManager: { select: { fullName: true } }, teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLeadUserId: true } },
         requests: { where: { status: { notIn: ["FULFILLED", "CANCELLED", "REJECTED"] } }, select: { requestedByUserId: true, numberOfResources: true, projectTeam: { select: { teamLeadUserId: true } }, assignments: { where: { status: { notIn: ["CANCELLED", "RELEASED"] } }, select: { id: true } } } },
         milestones: { orderBy: { dueDate: "asc" }, select: { id: true, title: true, dueDate: true, status: true } },
         risks: { orderBy: { createdAt: "desc" }, select: { id: true, title: true, severity: true, status: true, mitigation: true } },
      }, orderBy: { name: "asc" } })),
      loadHolidaySet(from, to), getResourceTimeOffContext(actor, userIds, from, to),
   ]);
   const visibleProjectIds = new Set(projects.map((project) => project.id));
   const leaveVisible = new Set(timeOff.authorizedUserIds);
   const offsets = timelineWorkingOffsets(period.from, period.span, holidays, workingWeekdays());
   const offset = (date: Date) => daysBetween(from, parseCalendarDay(date));
   const people: PmoData["people"] = users.map((user) => {
      const leave = timeOff.spans.filter((entry) => entry.userId === user.id);
      const intervals = leave.map((entry) => ({ startOff: offset(parseCalendarDay(entry.startDate)) + entry.startHalf, endOff: offset(parseCalendarDay(entry.endDate)) + entry.endHalf }));
      const assignments = user.projectAssignments.filter((a) => a.allocationPercentage > 0 && (a.status !== "RELEASED" || a.actualReleaseDate !== null));
      const bounds = assignments.map((assignment) => {
         const releases = [assignment.plannedReleaseDate, assignment.actualReleaseDate].filter((date): date is Date => date !== null);
         return { assignment, startOff: offset(assignment.startDate), endOff: releases.length ? offset(new Date(Math.min(...releases.map((date) => date.getTime())))) : period.span };
      });
      const current = assignments.filter((assignment) => isAssignmentEffective(assignment, now) && assignment.allocationPercentage > 0);
      const known = leaveVisible.has(user.id);
      return {
         id: user.id, name: user.fullName, title: user.jobTitle ?? "", department: user.department?.name ?? "Unassigned", unitId: user.department?.unitId ?? null, unit: user.department?.unit?.name ?? "Unassigned",
         requiresProject: requiresProject(user.department?.name, user.department?.kind), skills: user.skills.filter((skill) => skill.skill.active).map((skill) => skill.skill.name),
         currentPercent: current.reduce((sum, assignment) => sum + assignment.allocationPercentage, 0), shared: new Set(current.map((assignment) => assignment.projectId)).size > 1,
         days: offsets.map((day) => ({ offset: day, allocation: bounds.filter((entry) => day >= entry.startOff && day < entry.endOff).reduce((sum, entry) => sum + entry.assignment.allocationPercentage, 0), available: known ? 1 - leaveFractionOnDay(day, intervals) : null })),
         assignments: bounds.filter((entry) => entry.startOff < period.span && entry.endOff > 0 && visibleProjectIds.has(entry.assignment.projectId)).map(({ assignment, startOff, endOff }) => {
            const contribution = assignmentContribution({ startOff, endOff, percent: assignment.allocationPercentage }, known ? intervals : [], offsets, period.span);
            return { id: assignment.id, projectId: assignment.projectId, projectName: assignment.project.name, percent: assignment.allocationPercentage,
               start: formatCalendarDay(assignment.startDate), end: endOff === period.span && !assignment.plannedReleaseDate && !assignment.actualReleaseDate ? null : formatCalendarDay(addCalendarDays(from, endOff)), current: isAssignmentEffective(assignment, now), lead: assignment.teamLead?.fullName ?? null,
               plannedDays: contribution.plannedDays, contribution: known ? contribution : null };
         }),
         timeOff: leave.map(({ id, startDate, endDate, label }) => ({ id, startDate, endDate, label })),
      };
   });
   const resultProjects: PmoData["projects"] = projects.map((project) => ({
      id: project.id, name: project.name, code: project.projectCode, status: project.status, unitId: project.unitId, unit: project.unit?.name ?? "Unassigned",
      manager: project.developmentManager?.fullName ?? null, leads: new Set(project.teams.map((team) => team.teamLeadUserId)).size,
      unmetDemand: hasCapability(actor, "canViewAllRequests") || hasCapability(actor, "canManageRequests") || hasCapability(actor, "canCreateRequest")
         ? project.requests.filter((request) => canViewRequestDetail(actor, request)).reduce((sum, request) => sum + Math.max(0, request.numberOfResources - request.assignments.length), 0) : null,
      milestones: project.milestones.map((milestone) => ({ ...milestone, dueDate: formatCalendarDay(milestone.dueDate) })), risks: project.risks,
   }));
   const unitMap = new Map<number, string>();
   for (const entry of [...people, ...resultProjects]) if (entry.unitId !== null) unitMap.set(entry.unitId, entry.unit);
   return { period, today, people, projects: resultProjects, units: [...unitMap].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
      scopeLabel: projectIds === null ? "Organisation-wide resource visibility" : "Your permitted people and projects", canEditProjects: hasCapability(actor, "canEditProjects"), canOpenProjects: hasCapability(actor, "canViewProjects") };
}
