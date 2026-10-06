import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import type { ResourceRequest, RequestStatus, RequestPriority } from "@/generated/prisma/client";
import { ResourceCommandError } from "@/lib/resourceAssignments";

export type { ResourceRequest, RequestStatus, RequestPriority };

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
   REQUESTED: "Requested",
   UNDER_REVIEW: "Under Review",
   PARTIALLY_FULFILLED: "Partially Fulfilled",
   FULFILLED: "Fulfilled",
   REJECTED: "Rejected",
   CANCELLED: "Cancelled",
};

export const REQUEST_PRIORITY_LABEL: Record<RequestPriority, string> = {
   LOW: "Low",
   MEDIUM: "Medium",
   HIGH: "High",
   CRITICAL: "Critical",
};

export interface CreateRequestData {
   projectId: number;
   projectTeamId?: number | null;
   requestedByUserId: number;
   requiredStaffRoleId?: number | null;
   requestedProjectRole?: string | null;
   numberOfResources: number;
   allocationPercentage: number;
   requiredFromDate: Date;
   requiredUntilDate: Date;
   priority: RequestPriority;
   reason?: string | null;
   comments?: string | null;
}

export async function createRequest(data: CreateRequestData): Promise<ResourceRequest> {
   if (!Number.isInteger(data.numberOfResources) || data.numberOfResources < 1) throw new ResourceCommandError("Number of resources must be at least 1.");
   if (!Number.isInteger(data.allocationPercentage) || data.allocationPercentage < 1 || data.allocationPercentage > 100) throw new ResourceCommandError("Allocation must be an integer between 1 and 100.");
   if (Number.isNaN(data.requiredFromDate.getTime()) || Number.isNaN(data.requiredUntilDate.getTime()) || data.requiredUntilDate <= data.requiredFromDate) throw new ResourceCommandError("Request dates must be valid and end after start.");
   const [requester, project] = await Promise.all([
      prisma.user.findUnique({ where: { id: data.requestedByUserId }, select: { id: true, isActive: true, isSuspended: true } }),
      prisma.project.findUnique({ where: { id: data.projectId }, select: { id: true, status: true } }),
   ]);
   if (!requester?.isActive || requester.isSuspended) throw new ResourceCommandError("Inactive or suspended users cannot create requests.");
   if (!project || project.status === "CANCELLED" || project.status === "COMPLETED") throw new ResourceCommandError("Requests require an active project.");
   if (data.projectTeamId != null) {
      const team = await prisma.projectTeam.findUnique({ where: { id: data.projectTeamId }, select: { projectId: true, active: true } });
      if (!team || team.projectId !== data.projectId || !team.active) throw new ResourceCommandError("Project team does not belong to the selected active project.");
   }
   const request = await prisma.$transaction(async (tx) => {
      const created = await tx.resourceRequest.create({
      data: {
         projectId: data.projectId,
         projectTeamId: data.projectTeamId ?? null,
         requestedByUserId: data.requestedByUserId,
         requiredStaffRoleId: data.requiredStaffRoleId ?? null,
         requestedProjectRole: data.requestedProjectRole ?? null,
         numberOfResources: data.numberOfResources,
         allocationPercentage: data.allocationPercentage,
         requiredFromDate: data.requiredFromDate,
         requiredUntilDate: data.requiredUntilDate,
         priority: data.priority,
         reason: data.reason ?? null,
         comments: data.comments ?? null,
         status: "REQUESTED",
      },
      include: {
         requestedBy: { select: { fullName: true } },
         project: { select: { name: true } },
      },
      });
      await writeOperationalAudit(tx, {
      category: "ADMIN",
      actorId: data.requestedByUserId,
      action: "RESOURCE_REQUEST_CREATED",
      details: `Request #${created.id} for ${data.numberOfResources}x ${data.requestedProjectRole ?? "resource"} on "${created.project?.name ?? ""}" (${data.allocationPercentage}%, ${data.requiredFromDate.toISOString().slice(0, 10)} to ${data.requiredUntilDate.toISOString().slice(0, 10)}).`,
      });
      return created;
   });

   // Notify resource managers
   const managers = await prisma.user.findMany({
      where: {
         isActive: true,
         OR: [{ isSuperAdmin: true }, { adminRole: { canManageRequests: true } }],
      },
      select: { id: true, email: true },
   });

   for (const manager of managers) {
      await notify("RESOURCE_REQUEST_CREATED", {
         userId: manager.id,
         to: manager.email,
         subject: `New resource request for ${request.project?.name ?? "a project"}`,
         text: `${request.requestedBy?.fullName ?? "A team lead"} requested ${data.numberOfResources}x ${data.requestedProjectRole ?? "resource"} for ${request.project?.name ?? "a project"}.`,
         link: "/admin/resource-demand",
      });
   }

   return request;
}

export async function getRequestById(id: number) {
   return prisma.resourceRequest.findUnique({
      where: { id },
      include: {
         project: { select: { id: true, name: true, projectCode: true } },
         projectTeam: { select: { id: true, name: true, teamLeadUserId: true } },
         requestedBy: { select: { id: true, fullName: true } },
         requiredStaffRole: { select: { id: true, name: true } },
         reviewedBy: { select: { id: true, fullName: true } },
         candidates: {
            include: {
               user: { select: { id: true, fullName: true, role: { select: { name: true } } } },
               proposedBy: { select: { id: true, fullName: true } },
            },
         },
         requiredSkills: {
            include: { skill: { select: { id: true, name: true, code: true } } },
         },
         assignments: {
            include: {
               user: { select: { id: true, fullName: true } },
            },
         },
      },
   });
}

export async function getRequestsForTeamLead(userId: number) {
   return prisma.resourceRequest.findMany({
      where: { requestedByUserId: userId },
      include: {
         project: { select: { id: true, name: true, projectCode: true, unitId: true } },
         projectTeam: { select: { id: true, name: true } },
         requiredStaffRole: { select: { id: true, name: true } },
         _count: { select: { candidates: true, assignments: true } },
      },
      orderBy: { createdAt: "desc" },
   });
}

export async function getAllRequests(filters?: {
   status?: RequestStatus;
   priority?: RequestPriority;
   projectId?: number;
}) {
   return prisma.resourceRequest.findMany({
      where: {
         ...(filters?.status ? { status: filters.status } : {}),
         ...(filters?.priority ? { priority: filters.priority } : {}),
         ...(filters?.projectId ? { projectId: filters.projectId } : {}),
      },
      include: {
         project: { select: { id: true, name: true, projectCode: true } },
         projectTeam: { select: { id: true, name: true } },
         requestedBy: { select: { id: true, fullName: true } },
         requiredStaffRole: { select: { id: true, name: true } },
         requiredSkills: { select: { skill: { select: { name: true } } } },
         candidates: { where: { status: { in: ["PROPOSED", "SELECTED"] } }, select: { id: true } },
         _count: { select: { assignments: true } },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
   });
}

export async function updateRequestStatus(
   requestId: number,
   status: RequestStatus,
   options?: {
      reviewedByUserId?: number;
      rejectionReason?: string;
   },
): Promise<ResourceRequest> {
   const allowedFrom: RequestStatus[] = status === "UNDER_REVIEW" ? ["REQUESTED"] : status === "REJECTED" ? ["REQUESTED", "UNDER_REVIEW"] : [];
   if (allowedFrom.length === 0) throw new ResourceCommandError("Unsupported ordinary request transition.");
   return prisma.$transaction(async (tx) => {
      const changed = await tx.resourceRequest.updateMany({
         where: { id: requestId, status: { in: allowedFrom } },
         data: {
         status,
         reviewedByUserId: options?.reviewedByUserId ?? null,
         reviewedAt: options?.reviewedByUserId ? new Date() : undefined,
         rejectionReason: options?.rejectionReason ?? null,
         },
      });
      if (changed.count !== 1) throw new ResourceCommandError("Request is no longer in a reviewable state.");
      const request = await tx.resourceRequest.findUniqueOrThrow({ where: { id: requestId } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: options?.reviewedByUserId ?? null, action: "RESOURCE_REQUEST_STATUS_CHANGED", details: `Request #${requestId} changed to ${status}.` });
      return request;
   });
}

export async function reconcileRequestStatus(requestId: number): Promise<RequestStatus> {
   const request = await prisma.resourceRequest.findUnique({
      where: { id: requestId },
      include: {
         _count: { select: { assignments: true } },
      },
   });

   if (!request) return "REQUESTED";

   const fulfilled = request._count.assignments;
   const requested = request.numberOfResources;

   let newStatus: RequestStatus;
   if (fulfilled === 0) {
      newStatus = request.status === "REJECTED" || request.status === "CANCELLED" ? request.status : "UNDER_REVIEW";
   } else if (fulfilled < requested) {
      newStatus = "PARTIALLY_FULFILLED";
   } else {
      newStatus = "FULFILLED";
   }

   if (newStatus !== request.status) {
      await prisma.resourceRequest.update({
         where: { id: requestId },
         data: { status: newStatus },
      });
   }

   return newStatus;
}

export async function cancelRequest(requestId: number, cancelledByUserId: number): Promise<ResourceRequest> {
   const request = await prisma.$transaction(async (tx) => {
      const changed = await tx.resourceRequest.updateMany({
         where: { id: requestId, status: { in: ["REQUESTED", "UNDER_REVIEW", "PARTIALLY_FULFILLED"] } },
         data: { status: "CANCELLED" },
      });
      if (changed.count !== 1) throw new ResourceCommandError("Request can no longer be cancelled.");
      const updated = await tx.resourceRequest.findUniqueOrThrow({ where: { id: requestId } });
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: cancelledByUserId, action: "RESOURCE_REQUEST_CANCELLED",
         details: `Request #${requestId} cancelled.`,
      });
      return updated;
   });

   return request;
}

export async function getDemandStats() {
   const all = await prisma.resourceRequest.findMany({
      where: { status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] } },
      select: {
         numberOfResources: true,
         priority: true,
         status: true,
         requiredFromDate: true,
         _count: { select: { assignments: true } },
      },
   });

   let openRequests = 0;
   let criticalRequests = 0;
   let totalRequested = 0;
   let totalFulfilled = 0;
   let dueSoon = 0;
   const soonCutoff = new Date();
   soonCutoff.setDate(soonCutoff.getDate() + 14);

   for (const r of all) {
      openRequests++;
      if (r.priority === "CRITICAL") criticalRequests++;
      totalRequested += r.numberOfResources;
      totalFulfilled += r._count.assignments;
      if (r.requiredFromDate <= soonCutoff) dueSoon++;
   }

   return {
      openRequests,
      criticalRequests,
      totalResourcesRequested: totalRequested,
      resourcesFulfilled: totalFulfilled,
      unmetDemand: totalRequested - totalFulfilled,
      requestsDueSoon: dueSoon,
   };
}
