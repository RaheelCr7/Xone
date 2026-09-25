import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import { assessIntervalCapacity } from "@/lib/resourceAllocationMath";
import { ResourceCommandError, getIntervalCapacityForUser, validateAssignmentCommand } from "@/lib/resourceAssignments";
import { assessCandidate, SUITABILITY_LABEL, type CandidateAssessment } from "@/lib/resourceCapacity";
import type { ResourceRequestCandidate, CandidateStatus } from "@/generated/prisma/client";

export type { ResourceRequestCandidate, CandidateStatus };
export { SUITABILITY_LABEL };
export type { CandidateAssessment };

export async function getCandidatesForRequest(requestId: number) {
   return prisma.resourceRequestCandidate.findMany({
      where: { resourceRequestId: requestId },
      include: {
         user: {
            select: {
               id: true,
               fullName: true,
               role: { select: { name: true } },
               projectAssignments: {
                  where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
                  include: { project: { select: { id: true, name: true } } },
               },
            },
         },
         proposedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { proposedAt: "asc" },
   });
}

export async function proposeCandidate(data: {
   resourceRequestId: number;
   userId: number;
   proposedAllocationPercentage: number;
   proposedStartDate: Date;
   proposedEndDate: Date | null;
   proposedByUserId: number;
   comments?: string | null;
   confirmed?: boolean;
}): Promise<{ candidate?: ResourceRequestCandidate; overallocation?: { wouldBeTotal: number }; requiresConfirmation: boolean }> {
   if (!Number.isInteger(data.proposedAllocationPercentage) || data.proposedAllocationPercentage <= 0 || data.proposedAllocationPercentage > 100) throw new ResourceCommandError("Candidate allocation must be an integer between 1 and 100.");
   if (Number.isNaN(data.proposedStartDate.getTime()) || (data.proposedEndDate && (Number.isNaN(data.proposedEndDate.getTime()) || data.proposedEndDate <= data.proposedStartDate))) throw new ResourceCommandError("Candidate dates are invalid.");
   const request = await prisma.resourceRequest.findUnique({
      where: { id: data.resourceRequestId },
      include: { _count: { select: { assignments: true } }, projectTeam: true },
   });
   if (!request) throw new ResourceCommandError("Resource request not found.");
   if (["FULFILLED", "REJECTED", "CANCELLED"].includes(request.status)) throw new ResourceCommandError("This request is no longer allocatable.");
   if (request._count.assignments >= request.numberOfResources) throw new ResourceCommandError("This request has no remaining headcount.");
   const candidateUser = await prisma.user.findUnique({ where: { id: data.userId }, select: { id: true, roleId: true, isActive: true, isSuspended: true } });
   if (!candidateUser?.isActive || candidateUser.isSuspended) throw new ResourceCommandError("Inactive or suspended users cannot be proposed.");
   if (request.requiredStaffRoleId && candidateUser.roleId !== request.requiredStaffRoleId) throw new ResourceCommandError("Candidate does not match the required staff role.");
   const duplicate = await prisma.resourceRequestCandidate.findFirst({ where: { resourceRequestId: data.resourceRequestId, userId: data.userId, status: { notIn: ["REJECTED", "WITHDRAWN"] } } });
   if (duplicate) throw new ResourceCommandError("This candidate has already been proposed for the request.");
   const capacity = await getIntervalCapacityForUser(data.userId, {
      allocationPercentage: data.proposedAllocationPercentage,
      startDate: data.proposedStartDate,
      plannedReleaseDate: data.proposedEndDate,
   });
   const wouldBeTotal = capacity.maximumResultingAllocation;
   const { isOverallocated } = capacity;

   if (isOverallocated && !data.confirmed) {
      return { overallocation: { wouldBeTotal }, requiresConfirmation: true };
   }

   const candidate = await prisma.$transaction(async (tx) => {
      const current = await tx.$queryRaw<Array<{ status: string; numberOfResources: number }>>`
         SELECT status, numberOfResources FROM ResourceRequest WHERE id = ${data.resourceRequestId} FOR UPDATE`;
      if (!current[0] || ["FULFILLED", "REJECTED", "CANCELLED"].includes(current[0].status)) {
         throw new ResourceCommandError("This request is no longer allocatable.");
      }
      const occupied = await tx.projectResourceAssignment.count({ where: { resourceRequestId: data.resourceRequestId } });
      if (occupied >= current[0].numberOfResources) throw new ResourceCommandError("This request has no remaining headcount.");
      const currentUser = await tx.user.findUnique({ where: { id: data.userId }, select: { roleId: true, isActive: true, isSuspended: true } });
      if (!currentUser?.isActive || currentUser.isSuspended) throw new ResourceCommandError("Inactive or suspended users cannot be proposed.");
      if (request.requiredStaffRoleId && currentUser.roleId !== request.requiredStaffRoleId) throw new ResourceCommandError("Candidate does not match the required staff role.");
      const proposed = await tx.resourceRequestCandidate.create({ data: {
         resourceRequestId: data.resourceRequestId,
         userId: data.userId,
         proposedAllocationPercentage: data.proposedAllocationPercentage,
         proposedStartDate: data.proposedStartDate,
         proposedEndDate: data.proposedEndDate,
         status: "PROPOSED",
         proposedByUserId: data.proposedByUserId,
         proposedAt: new Date(),
         comments: data.comments ?? null,
         overallocationConfirmed: isOverallocated && data.confirmed === true,
         confirmedMaxAllocation: isOverallocated && data.confirmed ? wouldBeTotal : null,
      },
      include: {
         user: { select: { id: true, fullName: true, email: true } },
      },
      });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.proposedByUserId,
      action: "RESOURCE_CANDIDATE_PROPOSED",
      targetUserId: data.userId,
      details: `Proposed ${proposed.user?.fullName ?? "user"} for request #${data.resourceRequestId} at ${data.proposedAllocationPercentage}%.`,
      });
      return proposed;
   }, { isolationLevel: "Serializable" });

   await notify("RESOURCE_CANDIDATE_PROPOSED", {
         userId: candidate.userId,
         to: candidate.user.email,
         subject: "You have been proposed for a project",
         text: `You have been proposed as a candidate for a resource request.`,
         link: "/resources/my-projects",
      });

   return { candidate, requiresConfirmation: false };
}

export async function allocateCandidate(
   candidateId: number,
   requestId: number,
   allocatedByUserId: number,
): Promise<void> {
   const candidate = await prisma.resourceRequestCandidate.findUnique({
      where: { id: candidateId },
      include: { resourceRequest: true },
   });

   if (!candidate) throw new Error("Candidate not found");
   if (candidate.resourceRequestId !== requestId) throw new ResourceCommandError("Candidate does not belong to the selected request.");
   await validateAssignmentCommand({
      projectId: candidate.resourceRequest.projectId,
      projectTeamId: candidate.resourceRequest.projectTeamId,
      userId: candidate.userId,
      allocationPercentage: candidate.proposedAllocationPercentage,
      startDate: candidate.proposedStartDate ?? new Date(),
      plannedReleaseDate: candidate.proposedEndDate,
      status: candidate.proposedStartDate && candidate.proposedStartDate > new Date() ? "PLANNED" : "ACTIVE",
   });

   await prisma.$transaction(async (tx) => {
      const current = await tx.resourceRequestCandidate.findUnique({ where: { id: candidateId }, include: { resourceRequest: true } });
      if (!current || current.resourceRequestId !== requestId || !["PROPOSED", "SELECTED"].includes(current.status)) throw new ResourceCommandError("Candidate is no longer allocatable.");
      if (["FULFILLED", "REJECTED", "CANCELLED"].includes(current.resourceRequest.status)) throw new ResourceCommandError("This request is no longer allocatable.");
      const assignmentCount = await tx.projectResourceAssignment.count({ where: { resourceRequestId: requestId } });
      if (assignmentCount >= current.resourceRequest.numberOfResources) throw new ResourceCommandError("Request headcount has already been fulfilled.");
      const existing = await tx.projectResourceAssignment.findFirst({ where: { resourceRequestId: requestId, userId: current.userId } });
      if (existing) throw new ResourceCommandError("This candidate has already been allocated.");
      const otherAssignments = await tx.projectResourceAssignment.findMany({ where: { userId: current.userId } });
      const candidateStart = current.proposedStartDate ?? new Date();
      const capacity = assessIntervalCapacity(otherAssignments, {
         allocationPercentage: current.proposedAllocationPercentage,
         startDate: candidateStart,
         plannedReleaseDate: current.proposedEndDate,
      });
      if (capacity.isOverallocated && (!current.overallocationConfirmed || capacity.maximumResultingAllocation > (current.confirmedMaxAllocation ?? 100))) {
         throw new ResourceCommandError(`Candidate availability changed; allocation would reach ${capacity.maximumResultingAllocation}% and needs a new confirmation.`);
      }
      const requestTeam = current.resourceRequest.projectTeamId != null
         ? await tx.projectTeam.findUnique({ where: { id: current.resourceRequest.projectTeamId }, select: { teamLeadUserId: true } })
         : null;
      await tx.projectResourceAssignment.create({
         data: {
            projectId: current.resourceRequest.projectId,
            projectTeamId: current.resourceRequest.projectTeamId,
            teamLeadUserId: requestTeam?.teamLeadUserId ?? null,
            userId: current.userId,
            projectRole: current.resourceRequest.requestedProjectRole,
            allocationPercentage: current.proposedAllocationPercentage,
            startDate: candidateStart,
            plannedReleaseDate: current.proposedEndDate ?? undefined,
            status: candidateStart > new Date() ? "PLANNED" : "ACTIVE",
            assignedByUserId: allocatedByUserId,
            resourceRequestId: requestId,
         },
      });
      const candidateUpdate = await tx.resourceRequestCandidate.updateMany({ where: { id: candidateId, status: { in: ["PROPOSED", "SELECTED"] } }, data: { status: "ALLOCATED" } });
      if (candidateUpdate.count !== 1) throw new ResourceCommandError("Candidate allocation was already processed.");
      const newCount = assignmentCount + 1;
      await tx.resourceRequest.update({ where: { id: requestId }, data: { status: newCount >= current.resourceRequest.numberOfResources ? "FULFILLED" : "PARTIALLY_FULFILLED" } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: allocatedByUserId, action: "RESOURCE_REQUEST_ALLOCATION_CREATED", targetUserId: current.userId, details: `Allocated user ${current.userId} for request #${requestId} from candidate #${candidateId}.` });
   }, { isolationLevel: "Serializable" });
}

export async function rejectCandidate(candidateId: number, rejectedByUserId: number): Promise<void> {
   await prisma.$transaction(async (tx) => {
      await tx.resourceRequestCandidate.update({ where: { id: candidateId }, data: { status: "REJECTED" } });
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: rejectedByUserId, action: "RESOURCE_CANDIDATE_REJECTED",
         details: `Candidate #${candidateId} rejected.`,
      });
   });
}

export async function getCandidateMatchingForRequest(requestId: number) {
   const request = await prisma.resourceRequest.findUnique({
      where: { id: requestId },
      include: {
         requiredStaffRole: { select: { id: true, name: true } },
      },
   });

   if (!request) return null;

   const candidates = await prisma.user.findMany({
      where: {
         isActive: true,
         isSuspended: false,
         ...(request.requiredStaffRoleId ? { roleId: request.requiredStaffRoleId } : {}),
      },
      select: {
         id: true,
         fullName: true,
         role: { select: { name: true } },
         projectAssignments: {
            where: { status: { notIn: ["CANCELLED", "RELEASED"] } },
            include: { project: { select: { id: true, name: true } } },
         },
      },
      orderBy: { fullName: "asc" },
   });

   return {
      request,
      candidates: candidates.map((user) => {
         const assessment = assessCandidate(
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

         return {
            userId: user.id,
            fullName: user.fullName,
            roleName: user.role?.name ?? null,
            currentAssignments: user.projectAssignments.map((a) => ({
               projectName: a.project.name,
               allocation: a.allocationPercentage,
               startDate: a.startDate,
               plannedReleaseDate: a.plannedReleaseDate,
            })),
            assessment,
         };
      }),
   };
}
