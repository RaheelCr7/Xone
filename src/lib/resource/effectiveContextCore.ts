// Pure builder for the F1 → F2 contract: given raw rows, derive the effective
// Resource context for a user on a date. No Prisma / server-only imports.
import { deriveUtilizationStatus, isAssignmentEffective, type UtilizationStatus } from "@/lib/resourceAllocationMath";

interface TeamLeadRef {
   userId: number;
   fullName: string;
   /** Active and not suspended. Undefined = not asserted by the caller (treated as true). */
   isActive?: boolean;
   /** Currently leads an active team on the assignment's project. Undefined = not asserted (treated as true). */
   leadsProject?: boolean;
}

export interface EffectiveContextAssignmentRow {
   id: number;
   projectId: number;
   projectCode: string;
   projectName: string;
   projectRole: string | null;
   projectManager?: { userId: number; fullName: string; roleName?: string } | null;
   projectTeamId: number | null;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   actualReleaseDate: Date | null;
   status: string;
   /** Historical snapshot stored on the assignment. */
   teamLead: TeamLeadRef | null;
   /** Current lead of the assignment's project team (legacy fallback only). */
   projectTeamLead: TeamLeadRef | null;
   /** The project's current Development Manager (legacy fallback when no period rows exist). */
   currentDevelopmentManager: { userId: number; fullName: string } | null;
}

export interface DevelopmentManagerPeriodRow {
   projectId: number;
   userId: number;
   fullName: string;
   effectiveFrom: Date;
   effectiveTo: Date | null;
}

export interface EffectiveAssignmentContext {
   assignmentId: number;
   projectId: number;
   projectCode: string;
   projectName: string;
   projectRole: string | null;
   projectManager?: { userId: number; fullName: string; roleName?: string } | null;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   status: string;
   responsibleTeamLead: {
      userId: number;
      fullName: string;
      source: "ASSIGNMENT" | "PROJECT_TEAM";
      /** Active, non-suspended user. */
      isActive: boolean;
      /** Currently leads an active team on this assignment's project. */
      leadsProject: boolean;
   } | null;
   developmentManager: { userId: number; fullName: string } | null;
}

export interface EffectiveResourceContext {
   userId: number;
   effectiveDate: Date;
   totalAllocation: number;
   utilizationStatus: UtilizationStatus;
   /** Derived: no effective assignment on the date, for someone who is expected to be on a project. */
   isBench: boolean;
   /** False for people outside the Project Delivery unit: having no project is normal for them. */
   requiresProject: boolean;
   /** Derived: two or more effective assignments on the date. */
   isShared: boolean;
   assignments: EffectiveAssignmentContext[];
   futureAssignments: EffectiveAssignmentContext[];
}

function leadContext(lead: TeamLeadRef, source: "ASSIGNMENT" | "PROJECT_TEAM") {
   return {
      userId: lead.userId, fullName: lead.fullName, source,
      isActive: lead.isActive ?? true, leadsProject: lead.leadsProject ?? true,
   };
}

export function developmentManagerAt(
   projectId: number,
   date: Date,
   periods: DevelopmentManagerPeriodRow[],
   fallback: { userId: number; fullName: string } | null,
): { userId: number; fullName: string } | null {
   const projectPeriods = periods.filter((period) => period.projectId === projectId);
   if (projectPeriods.length === 0) return fallback;
   const t = date.getTime();
   const covering = projectPeriods
      .filter((period) => period.effectiveFrom.getTime() <= t && (period.effectiveTo === null || period.effectiveTo.getTime() > t))
      .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];
   return covering ? { userId: covering.userId, fullName: covering.fullName } : null;
}

export function buildEffectiveResourceContext(
   userId: number,
   effectiveDate: Date,
   rows: EffectiveContextAssignmentRow[],
   periods: DevelopmentManagerPeriodRow[],
   requiresProject = true,
): EffectiveResourceContext {
   const toContext = (row: EffectiveContextAssignmentRow, at: Date): EffectiveAssignmentContext => ({
      assignmentId: row.id,
      projectId: row.projectId,
      projectCode: row.projectCode,
      projectName: row.projectName,
      projectRole: row.projectRole,
      projectManager: row.projectManager ?? null,
      allocationPercentage: row.allocationPercentage,
      startDate: row.startDate,
      plannedReleaseDate: row.plannedReleaseDate,
      status: row.status,
      responsibleTeamLead: row.teamLead
         ? leadContext(row.teamLead, "ASSIGNMENT")
         : row.projectTeamLead ? leadContext(row.projectTeamLead, "PROJECT_TEAM") : null,
      developmentManager: developmentManagerAt(row.projectId, at, periods, row.currentDevelopmentManager),
   });

   const effective = rows.filter((row) => isAssignmentEffective(row, effectiveDate));
   const future = rows
      .filter((row) => row.status !== "CANCELLED" && row.startDate.getTime() > effectiveDate.getTime() && !row.actualReleaseDate)
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
   const totalAllocation = effective.reduce((sum, row) => sum + row.allocationPercentage, 0);
   return {
      userId,
      effectiveDate,
      totalAllocation,
      utilizationStatus: deriveUtilizationStatus(totalAllocation),
      isBench: effective.length === 0 && requiresProject,
      requiresProject,
      isShared: effective.length >= 2,
      assignments: effective.map((row) => toContext(row, effectiveDate)),
      futureAssignments: future.map((row) => toContext(row, row.startDate)),
   };
}
