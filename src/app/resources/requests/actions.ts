"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireCapability, hasCapability, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createRequest, cancelRequest, updateRequestStatus } from "@/lib/resourceRequests";
import { proposeCandidate, allocateCandidate, rejectCandidate } from "@/lib/resourceCandidates";
import { canProposeToRequest } from "@/lib/requestVisibility";
import { ResourceCommandError } from "@/lib/resourceAssignments";
import { notify } from "@/lib/email";

function fail(message: string, path: string): never {
   redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function createResourceRequestAction(formData: FormData) {
   const user = await requireUser();

   const canCreate = hasCapability(user, "canCreateRequest");
   if (!canCreate) fail("You do not have permission to create resource requests.", "/resources");

   const projectId = Number(formData.get("projectId"));
   const projectTeamId = formData.get("projectTeamId") ? Number(formData.get("projectTeamId")) : null;
   const requiredStaffRoleId = formData.get("requiredStaffRoleId") ? Number(formData.get("requiredStaffRoleId")) : null;
   const requestedProjectRole = String(formData.get("requestedProjectRole") ?? "").trim() || null;
   const numberOfResources = Number(formData.get("numberOfResources"));
   const allocationPercentage = Number(formData.get("allocationPercentage"));
   const requiredFromDate = new Date(String(formData.get("requiredFromDate")));
   const requiredUntilDate = new Date(String(formData.get("requiredUntilDate")));
   const priority = String(formData.get("priority") ?? "MEDIUM") as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
   const reason = String(formData.get("reason") ?? "").trim() || null;
   const comments = String(formData.get("comments") ?? "").trim() || null;

   if (!projectId) fail("Project is required.", "/resources");
   if (!numberOfResources || numberOfResources < 1) fail("Number of resources must be at least 1.", "/resources");
   if (!allocationPercentage || allocationPercentage < 1 || allocationPercentage > 100) fail("Allocation must be between 1 and 100.", "/resources");
   if (!requiredFromDate || !requiredUntilDate) fail("Date range is required.", "/resources");
   if (requiredFromDate >= requiredUntilDate) fail("End date must be after start date.", "/resources");

   // Team Lead authorization: can only create for teams they lead
   if (!hasCapability(user, "canManageRequests") && !isSuperAdmin(user)) {
      if (!projectTeamId) fail("A project team is required for team-lead requests.", "/resources");
      const team = await prisma.projectTeam.findUnique({
         where: { id: projectTeamId },
         select: { teamLeadUserId: true, projectId: true },
      });
      if (team?.teamLeadUserId !== user.id || team?.projectId !== projectId) {
         fail("You can only create requests for a team you lead on the selected project.", "/resources");
      }
   }

   const request = await createRequest({
      projectId,
      projectTeamId,
      requestedByUserId: user.id,
      requiredStaffRoleId,
      requestedProjectRole,
      numberOfResources,
      allocationPercentage,
      requiredFromDate,
      requiredUntilDate,
      priority,
      reason,
      comments,
   });

   revalidatePath("/resources/requests");
   revalidatePath("/admin/resource-demand");
   redirect(`/resources/requests/${request.id}?created=1`);
}

export async function cancelRequestAction(formData: FormData) {
   const user = await requireUser();
   const requestId = Number(formData.get("requestId"));

   if (!requestId) fail("Request ID is required.", "/resources/requests");

   const request = await prisma.resourceRequest.findUnique({
      where: { id: requestId },
      select: { requestedByUserId: true, status: true },
   });

   if (!request) fail("Request not found.", "/resources/requests");

   const isOwner = request.requestedByUserId === user.id;
   const canManage = hasCapability(user, "canManageRequests");
   if (!isOwner && !canManage) fail("Not authorized.", "/resources/requests");

   if (request.status === "FULFILLED" || request.status === "REJECTED") {
      fail("Cannot cancel a completed request.", `/resources/requests/${requestId}`);
   }

   await cancelRequest(requestId, user.id);

   revalidatePath("/resources/requests");
   revalidatePath("/admin/resource-demand");
   redirect("/resources/requests?cancelled=1");
}

export async function startReviewAction(formData: FormData) {
   await requireCapability("canManageRequests");

   const requestId = Number(formData.get("requestId"));
   if (!requestId) fail("Request ID is required.", "/admin/resource-demand");

   await updateRequestStatus(requestId, "UNDER_REVIEW", { reviewedByUserId: (await requireUser()).id });

   revalidatePath("/admin/resource-demand");
   revalidatePath(`/resources/requests/${requestId}`);
   redirect(`/admin/resource-demand/${requestId}?reviewing=1`);
}

export async function rejectRequestAction(formData: FormData) {
   await requireCapability("canManageRequests");

   const requestId = Number(formData.get("requestId"));
   const rejectionReason = String(formData.get("rejectionReason") ?? "").trim();

   if (!requestId) fail("Request ID is required.", "/admin/resource-demand");
   if (!rejectionReason) fail("Rejection reason is required.", `/admin/resource-demand/${requestId}`);

   const request = await prisma.resourceRequest.findUnique({
      where: { id: requestId },
      include: { requestedBy: { select: { id: true, fullName: true, email: true } } },
   });

   if (!request) fail("Request not found.", "/admin/resource-demand");

   await updateRequestStatus(requestId, "REJECTED", {
      reviewedByUserId: (await requireUser()).id,
      rejectionReason,
   });

   if (request.requestedBy) {
      await notify("RESOURCE_REQUEST_REJECTED", {
         userId: request.requestedBy.id,
         to: request.requestedBy.email,
         subject: "Your resource request has been rejected",
         text: `Your resource request #${requestId} has been rejected. Reason: ${rejectionReason}`,
         link: `/resources/requests/${requestId}`,
      });
   }

   revalidatePath("/admin/resource-demand");
   revalidatePath(`/resources/requests/${requestId}`);
   redirect("/admin/resource-demand?rejected=1");
}

export async function proposeCandidateAction(formData: FormData) {
   const user = await requireUser();
   const resourceRequestId = Number(formData.get("resourceRequestId"));
   const userId = Number(formData.get("userId"));
   const proposedAllocationPercentage = Number(formData.get("proposedAllocationPercentage"));
   const proposedStartDate = new Date(String(formData.get("proposedStartDate")));
   const proposedEndDate = formData.get("proposedEndDate") ? new Date(String(formData.get("proposedEndDate"))) : null;
   const comments = String(formData.get("comments") ?? "").trim() || null;
   const confirmed = formData.get("confirmed") === "true";

   const isManager = hasCapability(user, "canManageRequests");
   const detailPath = isManager ? `/admin/resource-demand/${resourceRequestId}` : `/resources/requests/${resourceRequestId}`;
   if (!Number.isSafeInteger(resourceRequestId) || resourceRequestId <= 0 || !Number.isSafeInteger(userId) || userId <= 0) fail("Missing required fields.", "/resources/requests");
   const request = await prisma.resourceRequest.findUnique({
      where: { id: resourceRequestId },
      select: { status: true, projectTeam: { select: { teamLeadUserId: true } } },
   });
   if (!request || !canProposeToRequest(user, request)) fail("Not authorized to propose for this request.", "/resources/requests");
   if (!isManager && confirmed) fail("Only Resource Managers may confirm overallocation.", detailPath);

   let result;
   try {
   result = await proposeCandidate({
      resourceRequestId,
      userId,
      proposedAllocationPercentage,
      proposedStartDate,
      proposedEndDate,
      proposedByUserId: user.id,
      comments,
      confirmed,
   });
   } catch (error) {
      if (error instanceof ResourceCommandError) fail(error.message, detailPath);
      throw error;
   }

   if (result.requiresConfirmation && !confirmed) {
      if (!isManager) fail("Candidate capacity changed; select another candidate.", detailPath);
      redirect(
         `/admin/resource-demand/${resourceRequestId}?confirmPropose=1&userId=${userId}&allocation=${proposedAllocationPercentage}`,
      );
   }

   revalidatePath(detailPath);
   redirect(`${detailPath}?proposed=1`);
}

export async function allocateCandidateAction(formData: FormData) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageRequests");
   if (!canManage) fail("Not authorized.", "/admin/resource-demand");

   const candidateId = Number(formData.get("candidateId"));
   const resourceRequestId = Number(formData.get("resourceRequestId"));

   if (!candidateId || !resourceRequestId) fail("Missing required fields.", "/admin/resource-demand");

   await allocateCandidate(candidateId, resourceRequestId, user.id);

   // Candidate fulfillment owns the status calculation in its serializable transaction.
   // Read that committed status for audit and notification without issuing a second mutation.
   const request = await prisma.resourceRequest.findUnique({
      where: { id: resourceRequestId },
      include: { requestedBy: { select: { id: true, email: true } } },
   });
   if (!request) fail("Resource request not found.", "/admin/resource-demand");
   const newStatus = request.status;

   // Notify TL
   if (request.requestedBy) {
      await notify(
         newStatus === "FULFILLED" ? "RESOURCE_REQUEST_FULFILLED" : "RESOURCE_REQUEST_PARTIALLY_FULFILLED",
         {
            userId: request.requestedBy.id,
            to: request.requestedBy.email,
            subject:
               newStatus === "FULFILLED"
                  ? "Your resource request has been fulfilled"
                  : "Your resource request has been partially fulfilled",
            text: `Request #${resourceRequestId} is now ${newStatus}.`,
            link: `/resources/requests/${resourceRequestId}`,
         },
      );
   }

   revalidatePath(`/admin/resource-demand/${resourceRequestId}`);
   revalidatePath("/resources");
   revalidatePath("/admin/resource-demand");
   redirect(`/admin/resource-demand/${resourceRequestId}?allocated=1`);
}

export async function rejectCandidateAction(formData: FormData) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageRequests");
   if (!canManage) fail("Not authorized.", "/admin/resource-demand");

   const candidateId = Number(formData.get("candidateId"));
   const resourceRequestId = Number(formData.get("resourceRequestId"));

   if (!candidateId) fail("Missing required fields.", `/admin/resource-demand/${resourceRequestId}`);

   await rejectCandidate(candidateId, user.id);

   revalidatePath(`/admin/resource-demand/${resourceRequestId}`);
   redirect(`/admin/resource-demand/${resourceRequestId}?candidateRejected=1`);
}
