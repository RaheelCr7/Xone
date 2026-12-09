import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import "server-only";
import { releaseDateForDisplay } from "./releaseDates";
import { userRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";
import { isAssignmentEffective } from "@/lib/resource/resourceAllocationMath";

export interface ManageAssignment {
   isLeadershipBooking?: boolean;
   predecessorAssignmentId?: number | null;
   projectStartDate?: Date | null;
   id: number;
   projectId: number;
   projectName: string;
   teamLeadUserId: number | null;
   teamLeadName: string | null;
   allocationPercentage: number;
   projectRole: string | null;
   status: "PLANNED" | "ACTIVE" | "RELEASE_SCHEDULED";
   startDate: Date;
   plannedReleaseDate: Date | null;
   releaseDate?: Date | null;
   projectEndDate?: Date | null;
   /** A move / Team Lead change already scheduled from this assignment. */
   pendingSuccessor: { projectName: string; teamLeadName: string | null; startDate: Date } | null;
}

interface ManageTarget {
   projectId: number;
   projectName: string;
   teamLeadUserId: number;
   teamLeadName: string;
}

export interface ResourceManageContext {
   assignments: ManageAssignment[];
   upcomingAssignments?: ManageAssignment[];
   /** Projects that can take a resource (Development Manager set, active team with a lead). */
   targets: ManageTarget[];
}

export async function getResourceManageContext(userId: number): Promise<ResourceManageContext> {
   const [rows, projects] = await Promise.all([
      withAutomaticRelations(prisma.projectResourceAssignment.findMany({
         where: { userId, status: { in: ["PLANNED", "ACTIVE", "RELEASE_SCHEDULED"] } },
         orderBy: { startDate: "asc" },
         select: {
            id: true, isLeadershipBooking: true, predecessorAssignmentId: true, projectId: true, teamLeadUserId: true, allocationPercentage: true, projectRole: true,
            status: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true,
            project: { select: { name: true, startDate: true, expectedEndDate: true } },
            teamLead: { select: { fullName: true } },
            projectTeam: { select: { teamLead: { select: { fullName: true } } } },
            successorAssignments: {
               where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
               orderBy: { id: "asc" },
               take: 1,
               select: { startDate: true, project: { select: { name: true, startDate: true, expectedEndDate: true } }, teamLead: { select: { fullName: true } } },
            },
         },
      })),
      withAutomaticRelations(prisma.project.findMany({
         where: { status: { in: ["ACTIVE", "PLANNED"] }, developmentManagerUserId: { not: null } },
         orderBy: { name: "asc" },
         select: {
            id: true, name: true,
            teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLead: { select: userRef } } },
         },
      })),
   ]);

   // An assignment whose end date has passed no longer counts (the daily job only tidies its status), so it is not actionable.
   const now = new Date();
   const open = rows.filter((row) => row.allocationPercentage > 0 && isAssignmentEffective(row, now));
   const toManageAssignment = (row: (typeof rows)[number]): ManageAssignment => {
      const successor = row.successorAssignments[0] ?? null;
      return {
         id: row.id,
         isLeadershipBooking: row.isLeadershipBooking,
         predecessorAssignmentId: row.predecessorAssignmentId,
         projectStartDate: row.project.startDate ?? null,
         projectId: row.projectId,
         projectName: row.project.name,
         teamLeadUserId: row.teamLeadUserId,
         teamLeadName: row.teamLead?.fullName ?? row.projectTeam?.teamLead?.fullName ?? null,
         allocationPercentage: row.allocationPercentage,
         projectRole: row.projectRole,
         status: row.startDate > now ? "PLANNED" : row.status === "RELEASE_SCHEDULED" ? "RELEASE_SCHEDULED" : "ACTIVE",
         startDate: row.startDate,
         plannedReleaseDate: row.plannedReleaseDate,
         releaseDate: releaseDateForDisplay(row.plannedReleaseDate, row.project.expectedEndDate),
         projectEndDate: row.project.expectedEndDate ?? null,
         pendingSuccessor: successor
            ? { projectName: successor.project.name, teamLeadName: successor.teamLead?.fullName ?? null, startDate: successor.startDate }
            : null,
      };
   };
   const assignments = open.map(toManageAssignment);
   const upcomingAssignments = rows.filter(row => row.allocationPercentage > 0 && row.startDate > now && isAssignmentEffective(row, row.startDate)).map(toManageAssignment);

   const targets: ManageTarget[] = projects.flatMap((project) =>
      project.teams.map((team) => ({
         projectId: project.id,
         projectName: project.name,
         teamLeadUserId: team.teamLead!.id,
         teamLeadName: team.teamLead!.fullName,
      })),
   );

   return { assignments, upcomingAssignments, targets };
}

/** Projects a person can be dropped onto (same eligibility as the Manage form's targets). */
export async function getAssignableProjects(): Promise<{ id: number; name: string }[]> {
   return withAutomaticRelations(prisma.project.findMany({
      where: {
         status: { in: ["ACTIVE", "PLANNED"] },
         developmentManagerUserId: { not: null },
         teams: { some: { active: true, teamLeadUserId: { not: null } } },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
   }));
}
