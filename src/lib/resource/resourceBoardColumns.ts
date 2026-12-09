import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { releaseDateForDisplay } from "./releaseDates";
import { prisma } from "@/lib/prisma";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import type { UserWithRole } from "@/lib/auth";
import { getResourceTimeOff } from "@/lib/resource/resourceTimeOff";
import { assignmentTimeOff } from "@/lib/resourceTimeOffView";
import { getProjectMemberCounts } from "@/lib/projectMembership";
import { addCalendarDays, localCalendarDay } from "@/lib/leave/leaveRules";
import {
   addDays,
   datesText,
   leadsText,
   maxDate,
   type BoardCard,
   type BoardColumn,
} from "@/lib/allocationBoardView";

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

export interface BoardColumnsOptions {
   actor: UserWithRole;
   userIds: number[];
   actorId: number;
   /** Can assign resources (so empty, assignable projects become drop targets). */
   canAssign: boolean;
   /** Can assign AND release, i.e. may move people between projects. */
   canMove: boolean;
   /** May release anyone; otherwise only the assignment's own Team Lead may. */
   canReleaseAll: boolean;
   includeDemand: boolean;
}

/** One column per project: who is on it today, who is arriving, who is leaving. Serialisable (no Dates). */
export async function getBoardColumns(options: BoardColumnsOptions): Promise<BoardColumn[]> {
   const now = new Date();
   const todayIso = dateOnly(now);

   const assignments = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: {
         userId: { in: options.userIds },
         status: { in: ["ACTIVE", "RELEASE_SCHEDULED", "PLANNED"] },
         OR: [{ plannedReleaseDate: null }, { plannedReleaseDate: { gt: now } }],
      },
      select: {
         isLeadershipBooking: true, id: true, userId: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true,
         actualReleaseDate: true, status: true, predecessorAssignmentId: true, teamLeadUserId: true,
         project: { select: { expectedEndDate: true } },
         teamLead: { select: { fullName: true } },
         projectTeam: { select: { teamLead: { select: { fullName: true } } } },
         successorAssignments: {
            where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
            orderBy: { id: "asc" },
            take: 1,
            select: { projectId: true, project: { select: { name: true } } },
         },
      },
   }));

   const today = localCalendarDay(now);
   const timeOff = await getResourceTimeOff(options.actor, options.userIds, today, addCalendarDays(today, 90));
   const cardsByProject = new Map<number, BoardCard[]>();
   for (const a of assignments) {
      const effective = isAssignmentEffective(
         { allocationPercentage: a.allocationPercentage, startDate: a.startDate, plannedReleaseDate: a.plannedReleaseDate, actualReleaseDate: a.actualReleaseDate, status: a.status },
         now,
      );
      const future = a.status === "PLANNED" && a.startDate.getTime() > now.getTime();
      if (!effective && !future) continue;

      const startIso = dateOnly(a.startDate);
      const displayRelease = releaseDateForDisplay(a.plannedReleaseDate, a.project?.expectedEndDate);
      const successor = a.successorAssignments[0] ?? null;
      const releaseMin = addDays(startIso, 1);
      const card: BoardCard = {
         key: `a${a.id}`,
         userId: a.userId,
         assignmentId: a.id,
         projectId: a.projectId,
         percent: a.allocationPercentage,
         teamLeadUserId: a.teamLeadUserId,
         teamLeadName: a.teamLead?.fullName ?? a.projectTeam?.teamLead?.fullName ?? null,
         moveMin: maxDate(releaseMin, todayIso),
         releaseMin,
         releaseMax: a.project?.expectedEndDate ? dateOnly(a.project.expectedEndDate) : undefined,
         releaseDefault: displayRelease ? dateOnly(displayRelease) : maxDate(releaseMin, todayIso),
         status: future ? "PLANNED" : a.status === "RELEASE_SCHEDULED" ? "RELEASE_SCHEDULED" : "ACTIVE",
         canMove: !a.isLeadershipBooking && !future && options.canMove && !successor,
         canRelease: !a.isLeadershipBooking && !future && !successor && (options.canReleaseAll || a.teamLeadUserId === options.actorId),
         leaves: null,
         starts: null,
         timeOff: assignmentTimeOff(timeOff, a.userId, startIso, a.plannedReleaseDate ? dateOnly(a.plannedReleaseDate) : null).map(({ id, label }) => ({ id, label })),
      };
      if (future) {
         card.starts = { on: startIso, cancelAssignmentId: a.predecessorAssignmentId };
      } else if (successor && a.plannedReleaseDate) {
         card.leaves = {
            on: dateOnly(displayRelease ?? a.plannedReleaseDate),
            toProject: successor.projectId === a.projectId ? null : successor.project.name,
            revert: "transfer",
         };
      } else if (a.status === "RELEASE_SCHEDULED" && a.plannedReleaseDate) {
         card.leaves = { on: dateOnly(displayRelease ?? a.plannedReleaseDate), toProject: null, revert: "release" };
      }
      const list = cardsByProject.get(a.projectId) ?? [];
      list.push(card);
      cardsByProject.set(a.projectId, list);
   }

   const targetFilter = {
      status: { in: ["ACTIVE", "PLANNED"] as ("ACTIVE" | "PLANNED")[] },
      developmentManagerUserId: { not: null },
      teams: { some: { active: true, teamLeadUserId: { not: null } } },
   };
   const projects = await withAutomaticRelations(await prisma.project.findMany({
      where: {
         OR: [
            { id: { in: [...cardsByProject.keys()] } },
            ...(options.canAssign || options.canMove ? [targetFilter] : []),
         ],
      },
      orderBy: { name: "asc" },
      select: {
         id: true, name: true, status: true, startDate: true, expectedEndDate: true, developmentManagerUserId: true,
         teams: {
            where: { active: true, teamLeadUserId: { not: null } },
            select: { teamLead: { select: { id: true, fullName: true, isActive: true, isSuspended: true } } },
         },
      },
   }));

   const demand = new Map<number, { count: number; roles: Set<string> }>();
   if (options.includeDemand && projects.length > 0) {
      const requests = await prisma.resourceRequest.findMany({
         where: { projectId: { in: projects.map((p) => p.id) }, status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] } },
         select: {
            projectId: true, numberOfResources: true, requestedProjectRole: true,
            requiredStaffRole: { select: { name: true } },
            assignments: { where: { status: { notIn: ["CANCELLED", "RELEASED"] } }, select: { id: true } },
         },
      });
      for (const request of requests) {
         const remaining = Math.max(0, request.numberOfResources - request.assignments.length);
         if (remaining === 0) continue;
         const entry = demand.get(request.projectId) ?? { count: 0, roles: new Set<string>() };
         entry.count += remaining;
         const role = request.requestedProjectRole ?? request.requiredStaffRole?.name;
         if (role) entry.roles.add(role);
         demand.set(request.projectId, entry);
      }
   }

   const memberCounts = await getProjectMemberCounts(projects.map(p => p.id), now);
   return projects.map((project) => {
      const leads = new Map<number, string>();
      for (const team of project.teams) {
         const lead = team.teamLead;
         if (lead && lead.isActive && !lead.isSuspended) leads.set(lead.id, lead.fullName);
      }
      const teamLeads = [...leads].map(([userId, name]) => ({ userId, name })).sort((a, b) => a.name.localeCompare(b.name));
      const open = demand.get(project.id);
      return {
         projectId: project.id,
         peopleCount: memberCounts.get(project.id) ?? 0,
         name: project.name,
         leadsText: leadsText(teamLeads.map((t) => t.name)),
         datesText: datesText(project.startDate ? dateOnly(project.startDate) : null, project.expectedEndDate ? dateOnly(project.expectedEndDate) : null),
         assignable: project.developmentManagerUserId !== null && teamLeads.length > 0 && (project.status === "ACTIVE" || project.status === "PLANNED"),
         teamLeads,
         openRequests: open?.count ?? 0,
         openRequestRoles: open ? [...open.roles].sort() : [],
         cards: cardsByProject.get(project.id) ?? [],
      };
   });
}
