import "server-only";
import { DomainError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { logAudit, writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import type { ProjectResourceAssignment, AssignmentStatus } from "@/generated/prisma/client";
import { evaluateProjectReadiness } from "@/lib/projectLeadershipRules";
import { assessIntervalCapacity, type IntervalCapacityResult } from "@/lib/resourceAllocationMath";
import { approvedAllocationMaximum, issueAllocationConfirmation } from "@/lib/allocationConfirmation";

export type { ProjectResourceAssignment };

export async function getIntervalCapacityForUser(
   userId: number,
   proposed: { allocationPercentage: number; startDate: Date; plannedReleaseDate?: Date | null; actualReleaseDate?: Date | null; status?: AssignmentStatus },
   excludeAssignmentId?: number,
): Promise<IntervalCapacityResult> {
   const assignments = await prisma.projectResourceAssignment.findMany({
      where: { userId, ...(excludeAssignmentId ? { id: { not: excludeAssignmentId } } : {}) },
   });
   return assessIntervalCapacity(assignments, proposed);
}

export class ResourceCommandError extends DomainError {
   constructor(message: string) { super(message, "RESOURCE_COMMAND"); }
}

export class AllocationReconfirmationError extends ResourceCommandError {
   readonly code = "ALLOCATION_CHANGED_RECONFIRM";
   constructor(readonly capacity: IntervalCapacityResult) {
      super(`ALLOCATION_CHANGED_RECONFIRM: allocation now reaches ${capacity.maximumResultingAllocation}%; confirm the new maximum.`);
   }
}

export type AssignmentConfirmationResult = {
   assignment?: ProjectResourceAssignment;
   overallocation?: { wouldBeTotal: number; conflictingAssignmentIds: number[]; conflictBoundaries: Date[] };
   confirmationToken?: string;
   code?: "ALLOCATION_CHANGED_RECONFIRM";
   requiresConfirmation: boolean;
};

export function reconfirmationResult(
   kind: "CREATE" | "UPDATE" | "MOVE",
   actorId: number | null,
   subjectId: number,
   input: string,
   capacity: IntervalCapacityResult,
   changed: boolean,
): AssignmentConfirmationResult {
   return {
      requiresConfirmation: true,
      ...(changed ? { code: "ALLOCATION_CHANGED_RECONFIRM" as const } : {}),
      overallocation: {
         wouldBeTotal: capacity.maximumResultingAllocation,
         conflictingAssignmentIds: capacity.conflictingAssignmentIds,
         conflictBoundaries: capacity.conflictBoundaries,
      },
      confirmationToken: issueAllocationConfirmation({
         kind, actorId, subjectId, input,
         maximumAllocation: capacity.maximumResultingAllocation,
      }),
   };
}

export function requireApprovedCapacity(capacity: IntervalCapacityResult, approvedMaximum: number | undefined): void {
   if (!capacity.isOverallocated) return;
   if (approvedMaximum === undefined) {
      throw new ResourceCommandError(`Overallocation requires explicit confirmation (${capacity.maximumResultingAllocation}%).`);
   }
   if (capacity.maximumResultingAllocation > approvedMaximum) throw new AllocationReconfirmationError(capacity);
}

const ASSIGNMENT_TRANSITIONS: Record<AssignmentStatus, AssignmentStatus[]> = {
   PLANNED: ["PLANNED", "ACTIVE", "CANCELLED"],
   ACTIVE: ["ACTIVE", "RELEASE_SCHEDULED", "RELEASED", "CANCELLED"],
   RELEASE_SCHEDULED: ["RELEASE_SCHEDULED", "ACTIVE", "RELEASED", "CANCELLED"],
   RELEASED: ["RELEASED"],
   CANCELLED: ["CANCELLED"],
};

export function canTransitionAssignment(from: AssignmentStatus, to: AssignmentStatus): boolean {
   return ASSIGNMENT_TRANSITIONS[from].includes(to);
}

export function assertAssignmentTransition(from: AssignmentStatus, to: AssignmentStatus): void {
   if (!canTransitionAssignment(from, to)) throw new ResourceCommandError(`Illegal assignment transition: ${from} → ${to}.`);
}

// Typed from the real client (not Prisma.TransactionClient) so the global `omit` in src/lib/prisma.ts is reflected; a tx client fits too.
type TeamLeadResolver = Pick<typeof prisma, "projectTeam" | "user">;

/**
 * Resolves the project team + responsible Team Lead for an assignment. A supplied
 * Team Lead must currently lead an active team on THIS project (so a lead from
 * another project can never own the resource); a supplied team yields its lead.
 * The returned lead id is the historical snapshot stored on the assignment.
 */
export async function resolveProjectTeamLead(
   db: TeamLeadResolver,
   projectId: number,
   input: { projectTeamId?: number | null; teamLeadUserId?: number | null },
): Promise<{ projectTeamId: number | null; teamLeadUserId: number | null }> {
   if (input.teamLeadUserId != null) {
      const team = await db.projectTeam.findFirst({ where: { projectId, teamLeadUserId: input.teamLeadUserId, active: true }, select: { id: true } });
      if (!team) throw new ResourceCommandError("The selected Team Lead does not lead a team on this project.");
      if (input.projectTeamId != null && input.projectTeamId !== team.id) {
         throw new ResourceCommandError("The selected team does not belong to the selected Team Lead.");
      }
      const lead = await db.user.findUnique({ where: { id: input.teamLeadUserId }, select: { isActive: true, isSuspended: true } });
      if (!lead || !lead.isActive || lead.isSuspended) throw new ResourceCommandError("The Team Lead must be an active user.");
      return { projectTeamId: team.id, teamLeadUserId: input.teamLeadUserId };
   }
   if (input.projectTeamId != null) {
      const team = await db.projectTeam.findUnique({ where: { id: input.projectTeamId }, select: { projectId: true, active: true, teamLeadUserId: true } });
      if (!team || team.projectId !== projectId) throw new ResourceCommandError("Project team does not belong to the selected project.");
      return { projectTeamId: input.projectTeamId, teamLeadUserId: team.teamLeadUserId ?? null };
   }
   return { projectTeamId: null, teamLeadUserId: null };
}

/** Operating-model gate: the project must have a Development Manager and 1..5 active Team Leads. */
export async function assertProjectLeadershipReady(projectId: number): Promise<void> {
   const [project, teams] = await Promise.all([
      prisma.project.findUnique({ where: { id: projectId }, select: { developmentManagerUserId: true } }),
      prisma.projectTeam.findMany({ where: { projectId, active: true, teamLeadUserId: { not: null } }, select: { teamLeadUserId: true } }),
   ]);
   const { ready, missing } = evaluateProjectReadiness({
      developmentManagerUserId: project?.developmentManagerUserId ?? null,
      activeTeamLeadIds: [...new Set((teams ?? []).map((team) => team.teamLeadUserId as number))],
   });
   if (!ready) throw new ResourceCommandError(`Project leadership is incomplete: this project needs ${missing.join(" and ")} before resources can be assigned. Set it up under Project readiness.`);
}

export async function validateAssignmentCommand(data: {
   projectId: number;
   projectTeamId?: number | null;
   userId: number;
   allocationPercentage: number;
   startDate?: Date | null;
   plannedReleaseDate?: Date | null;
   actualReleaseDate?: Date | null;
   status?: AssignmentStatus;
   existingStatus?: AssignmentStatus;
}): Promise<void> {
   if (!Number.isInteger(data.allocationPercentage) || data.allocationPercentage <= 0 || data.allocationPercentage > 100) {
      throw new ResourceCommandError("Allocation must be an integer between 1 and 100.");
   }
   const startDate = data.startDate ?? new Date();
   if (Number.isNaN(startDate.getTime())) throw new ResourceCommandError("A valid start date is required.");
   if (data.plannedReleaseDate && (Number.isNaN(data.plannedReleaseDate.getTime()) || data.plannedReleaseDate <= startDate)) throw new ResourceCommandError("Planned release must be a valid date after the start date.");
   if (data.actualReleaseDate && (Number.isNaN(data.actualReleaseDate.getTime()) || data.actualReleaseDate < startDate)) throw new ResourceCommandError("Actual release must be a valid date on or after the start date.");
   const status = data.status ?? data.existingStatus ?? "ACTIVE";
   if ((status === "ACTIVE" || status === "PLANNED") && data.actualReleaseDate) throw new ResourceCommandError("Active or planned assignments cannot have an actual release date.");
   if (status === "RELEASE_SCHEDULED" && !data.plannedReleaseDate) throw new ResourceCommandError("A scheduled release requires a planned release date.");
   if (status === "RELEASED" && !data.actualReleaseDate) throw new ResourceCommandError("A released assignment requires an actual release date.");
   if (data.existingStatus) assertAssignmentTransition(data.existingStatus, status);

   const [user, project] = await Promise.all([
      prisma.user.findUnique({ where: { id: data.userId }, select: { id: true, isActive: true, isSuspended: true } }),
      prisma.project.findUnique({ where: { id: data.projectId }, select: { id: true, status: true } }),
   ]);
   if (!user) throw new ResourceCommandError("Resource user not found.");
   if (!user.isActive || user.isSuspended) throw new ResourceCommandError("Inactive or suspended resources cannot receive new assignments.");
   if (!project) throw new ResourceCommandError("Project not found.");
   if (project.status === "CANCELLED" || project.status === "COMPLETED") throw new ResourceCommandError("Assignments require an active project.");
   if (data.projectTeamId != null) {
      const team = await prisma.projectTeam.findUnique({ where: { id: data.projectTeamId }, select: { id: true, projectId: true, active: true, teamLeadUserId: true } });
      if (!team || team.projectId !== data.projectId) throw new ResourceCommandError("Project team does not belong to the selected project.");
      if (!team.active) throw new ResourceCommandError("Assignments require an active project team.");
      if (team.teamLeadUserId != null && !data.existingStatus) {
         const lead = await prisma.user.findUnique({ where: { id: team.teamLeadUserId }, select: { isActive: true, isSuspended: true } });
         if (lead && (!lead.isActive || lead.isSuspended)) throw new ResourceCommandError("The project team's Team Lead is inactive; choose an active Team Lead.");
      }
   }
}

export async function getAssignmentById(id: number) {
   return prisma.projectResourceAssignment.findUnique({
      where: { id },
      include: {
         user: { select: { id: true, fullName: true, email: true } },
         project: { select: { id: true, name: true, projectCode: true } },
         projectTeam: { select: { id: true, name: true } },
      },
   });
}

export async function getAssignmentsByUser(userId: number) {
   return prisma.projectResourceAssignment.findMany({
      where: { userId },
      include: {
         project: { select: { id: true, name: true, projectCode: true, status: true } },
         projectTeam: { select: { id: true, name: true } },
      },
      orderBy: { startDate: "desc" },
   });
}

export async function createAssignment(data: {
   projectId: number;
   projectTeamId?: number | null;
   teamLeadUserId?: number | null;
   /** Admin operating-model path: require a valid Team Lead and complete project leadership. */
   requireTeamLead?: boolean;
   /** Distinct audit/notification identity for scheduled future assignments. */
   future?: boolean;
   userId: number;
   projectRole?: string | null;
   allocationPercentage: number;
   startDate?: Date | null;
   plannedReleaseDate?: Date | null;
   assignedByUserId?: number | null;
   notes?: string | null;
   confirmedMaximumAllocation?: number;
}): Promise<AssignmentConfirmationResult & { maximumResultingAllocation?: number }> {
   if (data.requireTeamLead) await assertProjectLeadershipReady(data.projectId);
   const owner = data.teamLeadUserId != null || data.projectTeamId != null
      ? await resolveProjectTeamLead(prisma, data.projectId, { projectTeamId: data.projectTeamId, teamLeadUserId: data.teamLeadUserId })
      : { projectTeamId: null, teamLeadUserId: null };
   if (data.requireTeamLead && owner.teamLeadUserId == null) throw new ResourceCommandError("Choose the Team Lead responsible for this resource.");
   data = { ...data, projectTeamId: owner.projectTeamId };
   await validateAssignmentCommand(data);
   if (data.confirmedMaximumAllocation !== undefined && (!Number.isFinite(data.confirmedMaximumAllocation) || data.confirmedMaximumAllocation <= 100)) {
      throw new ResourceCommandError("Invalid confirmed allocation maximum.");
   }
   const proposed = { allocationPercentage: data.allocationPercentage, startDate: data.startDate ?? new Date(), plannedReleaseDate: data.plannedReleaseDate };
   const precheck = await getIntervalCapacityForUser(data.userId, proposed);
   requireApprovedCapacity(precheck, data.confirmedMaximumAllocation);

   const result = await prisma.$transaction(async (tx) => {
      const concurrentAssignments = await tx.projectResourceAssignment.findMany({ where: { userId: data.userId } });
      const capacity = assessIntervalCapacity(concurrentAssignments, proposed);
      requireApprovedCapacity(capacity, data.confirmedMaximumAllocation);
      const created = await tx.projectResourceAssignment.create({
         data: {
            projectId: data.projectId,
            projectTeamId: data.projectTeamId ?? null,
            teamLeadUserId: owner.teamLeadUserId,
            userId: data.userId,
            projectRole: data.projectRole ?? null,
            allocationPercentage: data.allocationPercentage,
            startDate: proposed.startDate,
            plannedReleaseDate: data.plannedReleaseDate ?? null,
            status: data.startDate && data.startDate > new Date() ? "PLANNED" : "ACTIVE",
            assignedByUserId: data.assignedByUserId ?? null,
            notes: data.notes ?? null,
         },
      });
      await writeOperationalAudit(tx, {
         category: "ADMIN",
         actorId: data.assignedByUserId ?? null,
         action: data.future ? "RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED" : "RESOURCE_ASSIGNED",
         targetUserId: data.userId,
         details: `Assigned to project (id=${data.projectId}) at ${data.allocationPercentage}%.${capacity.isOverallocated ? ` OVERALLOCATION: total would be ${capacity.maximumResultingAllocation}%.` : ""} ${JSON.stringify({ after: { projectId: data.projectId, projectTeamId: data.projectTeamId ?? null, teamLeadUserId: owner.teamLeadUserId, allocationPercentage: data.allocationPercentage, startDate: proposed.startDate.toISOString(), plannedReleaseDate: data.plannedReleaseDate?.toISOString() ?? null } })}`,
      });
      return { assignment: created, capacity };
   }, { isolationLevel: "Serializable" });

   const [recipient, project] = await Promise.all([
      prisma.user.findUnique({ where: { id: data.userId }, select: { email: true } }),
      prisma.project.findUnique({ where: { id: data.projectId }, select: { name: true } }),
   ]);
   await notify(data.future ? "RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED" : "RESOURCE_ASSIGNED", {
      userId: data.userId,
      to: recipient?.email,
      subject: data.future ? `Upcoming assignment: ${project?.name ?? "a project"}` : `Assigned to ${project?.name ?? "a project"}`,
      text: data.future
         ? `You are scheduled to join ${project?.name ?? "a project"} on ${proposed.startDate.toISOString().slice(0, 10)} at ${data.allocationPercentage}% allocation.`
         : `You were assigned to ${project?.name ?? "a project"} at ${data.allocationPercentage}% allocation.`,
      link: "/resources/my-projects",
   });

   return { assignment: result.assignment, maximumResultingAllocation: result.capacity.maximumResultingAllocation, requiresConfirmation: false };
}

export async function createAssignmentWithConfirmation(data: {
   projectId: number;
   projectTeamId?: number | null;
   teamLeadUserId?: number | null;
   requireTeamLead?: boolean;
   future?: boolean;
   userId: number;
   projectRole?: string | null;
   allocationPercentage: number;
   startDate?: Date | null;
   plannedReleaseDate?: Date | null;
   assignedByUserId?: number | null;
   notes?: string | null;
   confirmed: boolean;
   confirmationToken?: string;
}): Promise<AssignmentConfirmationResult> {
   if (data.requireTeamLead) await assertProjectLeadershipReady(data.projectId);
   const owner = data.teamLeadUserId != null || data.projectTeamId != null
      ? await resolveProjectTeamLead(prisma, data.projectId, { projectTeamId: data.projectTeamId, teamLeadUserId: data.teamLeadUserId })
      : { projectTeamId: null, teamLeadUserId: null };
   if (data.requireTeamLead && owner.teamLeadUserId == null) throw new ResourceCommandError("Choose the Team Lead responsible for this resource.");
   await validateAssignmentCommand({ ...data, projectTeamId: owner.projectTeamId });
   const startDate = data.startDate ?? new Date();
   const input = JSON.stringify({
      projectId: data.projectId, projectTeamId: owner.projectTeamId,
      teamLeadUserId: owner.teamLeadUserId,
      userId: data.userId, projectRole: data.projectRole ?? null,
      allocationPercentage: data.allocationPercentage, startDate: startDate.toISOString(),
      plannedReleaseDate: data.plannedReleaseDate?.toISOString() ?? null,
      notes: data.notes ?? null,
   });
   const approvedMaximum = data.confirmed ? approvedAllocationMaximum(data.confirmationToken, {
      kind: "CREATE", actorId: data.assignedByUserId ?? null, subjectId: data.projectId, input,
   }) : null;
   const capacity = await getIntervalCapacityForUser(data.userId, {
      allocationPercentage: data.allocationPercentage,
      startDate,
      plannedReleaseDate: data.plannedReleaseDate,
   });
   const { isOverallocated } = capacity;
   const wouldBeTotal = capacity.maximumResultingAllocation;

   if (isOverallocated && (approvedMaximum === null || wouldBeTotal > approvedMaximum)) {
      return reconfirmationResult("CREATE", data.assignedByUserId ?? null, data.projectId, input, capacity, data.confirmed);
   }

   let result: Awaited<ReturnType<typeof createAssignment>>;
   try {
      result = await createAssignment({
         projectId: data.projectId, projectTeamId: owner.projectTeamId, teamLeadUserId: owner.teamLeadUserId,
         requireTeamLead: data.requireTeamLead, future: data.future,
         userId: data.userId, projectRole: data.projectRole,
         allocationPercentage: data.allocationPercentage, startDate,
         plannedReleaseDate: data.plannedReleaseDate,
         assignedByUserId: data.assignedByUserId, notes: data.notes,
         confirmedMaximumAllocation: approvedMaximum ?? undefined,
      });
   } catch (error) {
      if (error instanceof AllocationReconfirmationError) {
         return reconfirmationResult("CREATE", data.assignedByUserId ?? null, data.projectId, input, error.capacity, true);
      }
      throw error;
   }

   if ((result.maximumResultingAllocation ?? 0) > 100 && approvedMaximum !== null) {
      await logAudit({
         category: "ADMIN",
         actorId: data.assignedByUserId ?? null,
         action: "RESOURCE_OVERALLOCATION_CONFIRMED",
         targetUserId: data.userId,
         details: `Over-allocation confirmed up to ${approvedMaximum}% total; actual maximum ${result.maximumResultingAllocation}% (project id=${data.projectId}).`,
      });
   }

   return result;
}

export async function updateAssignment(
   assignmentId: number,
   data: Partial<{
      projectRole: string | null;
      allocationPercentage: number;
      projectTeamId: number | null;
      startDate: Date;
      plannedReleaseDate: Date | null;
      actualReleaseDate: Date | null;
      status: AssignmentStatus;
      notes: string | null;
   }>,
): Promise<ProjectResourceAssignment> {
   const result = await updateAssignmentWithConfirmation(assignmentId, data, false);
   if (result.requiresConfirmation) {
      throw new ResourceCommandError(`Overallocation requires explicit confirmation (${result.overallocation?.wouldBeTotal ?? "unknown"}%).`);
   }
   if (!result.assignment) throw new ResourceCommandError("Assignment update was not completed.");
   return result.assignment;
}

export async function updateAssignmentWithConfirmation(
   assignmentId: number,
   data: Partial<{
      projectRole: string | null;
      allocationPercentage: number;
      projectTeamId: number | null;
      startDate: Date;
      plannedReleaseDate: Date | null;
      actualReleaseDate: Date | null;
      status: AssignmentStatus;
      notes: string | null;
   }>,
   confirmed: boolean,
   actorId: number | null = null,
   confirmationToken?: string,
): Promise<AssignmentConfirmationResult> {
   const current = await prisma.projectResourceAssignment.findUnique({ where: { id: assignmentId } });
   if (!current) throw new ResourceCommandError("Assignment not found.");
   // Team Lead ownership is historical. Once an assignment has an owning team it can only
   // change through a dated revision (changeAssignmentTeamLead), never by overwriting it.
   let ownerSnapshot: { teamLeadUserId: number | null } | null = null;
   if (data.projectTeamId !== undefined && data.projectTeamId !== current.projectTeamId) {
      if (current.projectTeamId != null) {
         throw new ResourceCommandError("Change the Team Lead with an effective date (Change Team Lead) instead of editing the assignment in place.");
      }
      if (data.projectTeamId != null) {
         const owner = await resolveProjectTeamLead(prisma, current.projectId, { projectTeamId: data.projectTeamId });
         ownerSnapshot = { teamLeadUserId: owner.teamLeadUserId };
      }
   }
   const merged = {
      projectId: current.projectId,
      projectTeamId: data.projectTeamId === undefined ? current.projectTeamId : data.projectTeamId,
      userId: current.userId,
      allocationPercentage: data.allocationPercentage ?? current.allocationPercentage,
      startDate: data.startDate ?? current.startDate,
      plannedReleaseDate: data.plannedReleaseDate === undefined ? current.plannedReleaseDate : data.plannedReleaseDate,
      actualReleaseDate: data.actualReleaseDate === undefined ? current.actualReleaseDate : data.actualReleaseDate,
      status: data.status ?? current.status,
      existingStatus: current.status,
   };
   await validateAssignmentCommand(merged);
   const input = JSON.stringify({ assignmentId, updatedAt: current.updatedAt.toISOString(), changes: data });
   const approvedMaximum = confirmed ? approvedAllocationMaximum(confirmationToken, {
      kind: "UPDATE", actorId, subjectId: assignmentId, input,
   }) : null;
   const precheck = await getIntervalCapacityForUser(current.userId, merged, assignmentId);
   const { isOverallocated } = precheck;
   const wouldBeTotal = precheck.maximumResultingAllocation;
   if (isOverallocated && (approvedMaximum === null || wouldBeTotal > approvedMaximum)) {
      return reconfirmationResult("UPDATE", actorId, assignmentId, input, precheck, confirmed);
   }
   let assignment: ProjectResourceAssignment;
   try {
   assignment = await prisma.$transaction(async (tx) => {
      const latest = await tx.projectResourceAssignment.findUnique({ where: { id: assignmentId } });
      if (!latest) throw new ResourceCommandError("Assignment not found.");
      if (latest.status !== current.status || latest.updatedAt.getTime() !== current.updatedAt.getTime()) {
         throw new ResourceCommandError("Assignment changed while awaiting confirmation; review its current dates and capacity.");
      }
      const concurrentAssignments = await tx.projectResourceAssignment.findMany({ where: { userId: latest.userId, id: { not: assignmentId } } });
      const capacity = assessIntervalCapacity(concurrentAssignments, merged);
      requireApprovedCapacity(capacity, approvedMaximum ?? undefined);
      const updated = await tx.projectResourceAssignment.update({ where: { id: assignmentId }, data: { ...data, ...(ownerSnapshot ?? {}) } });
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const key of Object.keys(data) as (keyof typeof data)[]) {
         if (data[key] !== undefined && String(data[key]) !== String(latest[key as keyof typeof latest])) {
            before[key] = latest[key as keyof typeof latest];
            after[key] = data[key];
         }
      }
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, action: "RESOURCE_ASSIGNMENT_UPDATED", targetUserId: latest.userId, details: `Updated assignment #${assignmentId}. ${JSON.stringify({ before, after })}` });
      return updated;
   }, { isolationLevel: "Serializable" });
   } catch (error) {
      if (error instanceof AllocationReconfirmationError) {
         return reconfirmationResult("UPDATE", actorId, assignmentId, input, error.capacity, true);
      }
      throw error;
   }
   return { assignment, requiresConfirmation: false };
}
