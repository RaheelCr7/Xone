import "server-only";
import { userRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";

interface ManageAssignment {
   id: number;
   projectId: number;
   projectName: string;
   teamLeadUserId: number | null;
   teamLeadName: string | null;
   allocationPercentage: number;
   projectRole: string | null;
   status: "ACTIVE" | "RELEASE_SCHEDULED";
   startDate: Date;
   plannedReleaseDate: Date | null;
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
   /** Projects that can take a resource (Development Manager set, active team with a lead). */
   targets: ManageTarget[];
}

export async function getResourceManageContext(userId: number): Promise<ResourceManageContext> {
   const [rows, projects] = await Promise.all([
      prisma.projectResourceAssignment.findMany({
         where: { userId, status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] } },
         orderBy: { startDate: "asc" },
         select: {
            id: true, projectId: true, teamLeadUserId: true, allocationPercentage: true, projectRole: true,
            status: true, startDate: true, plannedReleaseDate: true,
            project: { select: { name: true } },
            teamLead: { select: { fullName: true } },
            projectTeam: { select: { teamLead: { select: { fullName: true } } } },
            successorAssignments: {
               where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
               orderBy: { id: "asc" },
               take: 1,
               select: { startDate: true, project: { select: { name: true } }, teamLead: { select: { fullName: true } } },
            },
         },
      }),
      prisma.project.findMany({
         where: { status: { in: ["ACTIVE", "PLANNED"] }, developmentManagerUserId: { not: null } },
         orderBy: { name: "asc" },
         select: {
            id: true, name: true,
            teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLead: { select: userRef } } },
         },
      }),
   ]);

   // An assignment whose end date has passed no longer counts (the daily job only tidies its status), so it is not actionable.
   const now = new Date();
   const open = rows.filter((row) => !row.plannedReleaseDate || row.plannedReleaseDate > now);
   const assignments: ManageAssignment[] = open.map((row) => {
      const successor = row.successorAssignments[0] ?? null;
      return {
         id: row.id,
         projectId: row.projectId,
         projectName: row.project.name,
         teamLeadUserId: row.teamLeadUserId,
         teamLeadName: row.teamLead?.fullName ?? row.projectTeam?.teamLead?.fullName ?? null,
         allocationPercentage: row.allocationPercentage,
         projectRole: row.projectRole,
         status: row.status as "ACTIVE" | "RELEASE_SCHEDULED",
         startDate: row.startDate,
         plannedReleaseDate: row.plannedReleaseDate,
         pendingSuccessor: successor
            ? { projectName: successor.project.name, teamLeadName: successor.teamLead?.fullName ?? null, startDate: successor.startDate }
            : null,
      };
   });

   const targets: ManageTarget[] = projects.flatMap((project) =>
      project.teams.map((team) => ({
         projectId: project.id,
         projectName: project.name,
         teamLeadUserId: team.teamLead!.id,
         teamLeadName: team.teamLead!.fullName,
      })),
   );

   return { assignments, targets };
}

/** Projects a person can be dropped onto (same eligibility as the Manage form's targets). */
export async function getAssignableProjects(): Promise<{ id: number; name: string }[]> {
   return prisma.project.findMany({
      where: {
         status: { in: ["ACTIVE", "PLANNED"] },
         developmentManagerUserId: { not: null },
         teams: { some: { active: true, teamLeadUserId: { not: null } } },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
   });
}
