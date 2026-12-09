"use server";
import { changeFutureAssignmentStart } from "@/lib/resource/resourceStartDates";
import { getAssignmentOwnership } from "@/lib/resourceAssignments";

import { findApprovedLeaveOverlap } from "@/lib/leave/availability";
import { formatLeaveRange } from "@/lib/leave/leaveRules";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireCapability, hasCapability } from "@/lib/auth";
import { readAllocationConfirmation } from "@/lib/allocationConfirmation";
import { safeResourceReturnTo } from "@/lib/resourceReturnTo";
import {
   ResourceCommandError,
   createAssignmentWithConfirmation,
   updateAssignmentWithConfirmation,
} from "@/lib/resourceAssignments";
import { cancelScheduledTransfer, changeAssignmentTeamLead, moveResource, type RevisionResult } from "@/lib/resourceTransfers";
import { processDueReleases, removeProjectMember, scheduleRelease, cancelScheduledRelease, changeReleaseDate } from "@/lib/resourceReleases";

function fail(message: string, path: string): never {
   redirect(`${path}?error=${encodeURIComponent(message)}`);
}

/** Where to land after an action: the person's resource page when the form came from there, else the project page. */
function backPath(formData: FormData, projectId: number): string {
   return safeResourceReturnTo(formData.get("returnTo"), `/admin/projects/${projectId}`);
}

/** Leadership controls change named project ownership as well as capacity. */
async function authorizeLeadershipChange(assignmentId: number, projectId: number, actor: Awaited<ReturnType<typeof requireUser>>, back: string) {
   if (!Number.isSafeInteger(assignmentId) || assignmentId <= 0 || !Number.isSafeInteger(projectId) || projectId <= 0) fail("Choose a valid assignment.", back);
   const ownership = await getAssignmentOwnership(assignmentId);
   if (!ownership || ownership.projectId !== projectId) fail("Assignment not found in this project.", back);
   if (ownership.isLeadershipBooking && (!hasCapability(actor, "canEditProjects") || !hasCapability(actor, "canManageProjectTeams"))) fail("Editing project leadership requires project and team management permissions.", back);
}

/** Rule violations become a friendly redirect; anything unexpected still surfaces. */
async function runOrFail<T>(path: string, command: () => Promise<T>): Promise<T> {
   try {
      return await command();
   } catch (error) {
      if (error instanceof ResourceCommandError) fail(error.message, path);
      throw error;
   }
}

export async function assignResourceAction(formData: FormData) {
   const user = await requireCapability("canAssignResources");

   const confirmed = formData.get("confirmed") === "true";
   const confirmationToken = String(formData.get("confirmationToken") ?? "");
   const [targetProjectRaw, targetLeadRaw] = String(formData.get("target") ?? "").split(":");
   const requestedProjectId = targetProjectRaw ? Number(targetProjectRaw) : Number(formData.get("projectId"));
   const back = backPath(formData, requestedProjectId);
   const confirmation = confirmed ? readAllocationConfirmation(confirmationToken) : null;
   if (confirmed && (!confirmation || confirmation.kind !== "CREATE" || confirmation.actorId !== user.id || confirmation.subjectId !== requestedProjectId)) {
      fail("Allocation confirmation expired or changed; submit the assignment again.", back);
   }
   let intent: Record<string, unknown> | null = null;
   if (confirmation) {
      try {
         intent = JSON.parse(confirmation.input) as Record<string, unknown>;
      } catch {
         fail("Allocation confirmation is invalid; submit the assignment again.", back);
      }
   }
   const projectId = intent ? Number(intent.projectId) : requestedProjectId;
   const teamLeadRaw = targetLeadRaw ?? formData.get("teamLeadUserId");
   const teamLeadUserId = intent ? (intent.teamLeadUserId == null ? null : Number(intent.teamLeadUserId)) : teamLeadRaw ? Number(teamLeadRaw) : null;
   const plannedReleaseDate = intent
      ? (intent.plannedReleaseDate ? new Date(String(intent.plannedReleaseDate)) : null)
      : formData.get("plannedReleaseDate") ? new Date(String(formData.get("plannedReleaseDate"))) : null;
   const future = formData.get("future") === "1";
   const userId = intent ? Number(intent.userId) : Number(formData.get("userId"));
   const projectRole = intent ? String(intent.projectRole ?? "").trim() || null : String(formData.get("projectRole") ?? "").trim() || null;
   const allocationPercentage = intent ? Number(intent.allocationPercentage) : Number(formData.get("allocationPercentage"));
   const startDate = intent ? new Date(String(intent.startDate)) : formData.get("startDate") ? new Date(String(formData.get("startDate"))) : new Date();
   const notes = intent ? String(intent.notes ?? "").trim() || null : String(formData.get("notes") ?? "").trim() || null;

   if (projectId !== requestedProjectId || !projectId || !userId || !allocationPercentage) {
      fail("Choose a project and Team Lead, and enter an allocation.", back);
   }

   if (future && startDate.getTime() <= Date.now()) {
      fail("A future assignment must start after today.", back);
   }
   const result = await runOrFail(back, () => createAssignmentWithConfirmation({
      projectId,
      teamLeadUserId,
      requireTeamLead: true,
      future: future || startDate.getTime() > Date.now(),
      userId,
      projectRole,
      allocationPercentage,
      startDate,
      plannedReleaseDate,
      assignedByUserId: user.id,
      notes,
      confirmed,
      confirmationToken: confirmed ? confirmationToken : undefined,
   }));

   if (result.requiresConfirmation) {
      redirect(
         `${back}?confirmAllocation=1&confirmProjectId=${projectId}&confirmationToken=${encodeURIComponent(result.confirmationToken ?? "")}`,
      );
   }

   revalidatePath(`/admin/projects/${projectId}`);
   revalidatePath(`/resources/${userId}`);
   revalidatePath("/resources");
   // F3: approved leave inside the assignment window is surfaced, never blocking and never changing the assignment.
   const windowEnd = plannedReleaseDate ?? new Date(startDate.getTime() + 90 * 24 * 60 * 60 * 1000);
   const overlapping = await findApprovedLeaveOverlap(userId, startDate, windowEnd).catch(() => []);
   const leaveNote = overlapping.length === 0 ? "" : `&leaveNote=${encodeURIComponent(overlapping.map((span) => formatLeaveRange(span)).join("; "))}`;
   redirect(`${back}?assigned=1${leaveNote}`);
}

export async function editAssignmentAction(formData: FormData) {
   const actor = await requireCapability("canEditAssignment");

   const assignmentId = Number(formData.get("assignmentId"));
   const projectId = Number(formData.get("projectId"));
   const assignment = await getAssignmentOwnership(assignmentId);
   if (!assignment || assignment.projectId !== projectId) fail("Assignment not found in this project.", `/admin/projects/${projectId}`);
   const confirmed = formData.get("confirmed") === "true";
   const confirmationToken = String(formData.get("confirmationToken") ?? "");
   const confirmation = confirmed ? readAllocationConfirmation(confirmationToken) : null;
   if (confirmed && (!confirmation || confirmation.kind !== "UPDATE" || confirmation.actorId !== actor.id || confirmation.subjectId !== assignmentId)) {
      fail("Allocation confirmation expired or changed; review the assignment again.", `/admin/projects/${projectId}`);
   }
   type EditIntent = { assignmentId: number; changes: { projectRole: string | null; allocationPercentage: number; notes: string | null } };
   let intent: EditIntent | null = null;
   if (confirmation) {
      try {
         intent = JSON.parse(confirmation.input) as EditIntent;
      } catch {
         fail("Allocation confirmation is invalid; review the assignment again.", `/admin/projects/${projectId}`);
      }
      if (!intent || intent.assignmentId !== assignmentId || !intent.changes || !Number.isFinite(intent.changes.allocationPercentage)) {
         fail("Allocation confirmation is invalid; review the assignment again.", `/admin/projects/${projectId}`);
      }
   }
   const changes = intent?.changes ?? {
      projectRole: String(formData.get("projectRole") ?? "").trim() || null,
      allocationPercentage: Number(formData.get("allocationPercentage")),
      notes: String(formData.get("notes") ?? "").trim() || null,
   };

   const result = await runOrFail(`/admin/projects/${projectId}`, () => updateAssignmentWithConfirmation(assignmentId, changes, confirmed, actor.id, confirmationToken));
   if (result.requiresConfirmation) {
      redirect(`/admin/projects/${projectId}?confirmEdit=1&reconfirm=${result.code === "ALLOCATION_CHANGED_RECONFIRM" ? "1" : "0"}&confirmationToken=${encodeURIComponent(result.confirmationToken ?? "")}`);
   }

   revalidatePath(`/admin/projects/${projectId}`);
   revalidatePath("/resources");
   redirect(`/admin/projects/${projectId}?updated=1`);
}

export async function changeStartDateAction(formData: FormData) {
   const actor = await requireCapability("canEditAssignment");
   const assignmentId = Number(formData.get("assignmentId"));
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   await authorizeLeadershipChange(assignmentId, projectId, actor, back);
   const startDate = new Date(String(formData.get("startDate") ?? ""));
   const changed = await runOrFail(back, () => changeFutureAssignmentStart(assignmentId, startDate, actor.id));
   for (const path of [`/admin/projects/${projectId}`, `/admin/users/${changed.userId}`, `/resources/${changed.userId}`, "/resources", "/resources/timeline", "/resources/my-projects", "/home"]) revalidatePath(path);
   redirect(`${back}?updated=1`);
}

export async function removeProjectMemberAction(formData: FormData) {
   const actor = await requireUser();
   const assignmentId = Number(formData.get("assignmentId"));
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   await authorizeLeadershipChange(assignmentId, projectId, actor, back);
   if (!Number.isSafeInteger(assignmentId) || assignmentId <= 0 || !Number.isSafeInteger(projectId) || projectId <= 0) fail("Choose a valid assignment.", back);
   const ownership = await getAssignmentOwnership(assignmentId);
   if (!ownership || ownership.projectId !== projectId) fail("Assignment does not belong to this project.", back);
   if (!hasCapability(actor, "canScheduleRelease") && !hasCapability(actor, "canManageProjectTeams") && ownership.teamLeadUserId !== actor.id) fail("You cannot remove this person from the project.", back);
   const removed = await runOrFail(back, () => removeProjectMember(assignmentId, actor.id));
   for (const path of [`/admin/projects/${projectId}`, `/admin/users/${removed.userId}`, `/resources/${removed.userId}`, "/resources", "/resources/pmo", "/resources/timeline"]) revalidatePath(path);
   redirect(`${back}?removed=1`);
}

export async function scheduleReleaseAction(formData: FormData) {
   const user = await requireUser();
   const canSchedule = hasCapability(user, "canScheduleRelease");
   const canManageAll = hasCapability(user, "canManageProjectTeams");

   const assignmentId = Number(formData.get("assignmentId"));
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   await authorizeLeadershipChange(assignmentId, projectId, user, back);
   const plannedReleaseDate = new Date(String(formData.get("plannedReleaseDate")));
   const releaseReason = String(formData.get("releaseReason") ?? "").trim() || null;

   if (!canSchedule && !canManageAll) {
      const ownership = await getAssignmentOwnership(assignmentId);
      if (!ownership?.projectTeamId || ownership.teamLeadUserId !== user.id) fail("Not authorized.", back);
   }

   const released = await runOrFail(back, () => scheduleRelease(assignmentId, {
      plannedReleaseDate,
      releaseReason,
      scheduledByUserId: user.id,
   }));

   revalidatePath(`/admin/projects/${projectId}`);
   await processDueReleases([assignmentId]);
   revalidatePath(`/resources/${released.userId}`);
   revalidatePath("/resources");
   redirect(`${back}?releaseScheduled=1`);
}

export async function cancelReleaseAction(formData: FormData) {
   const user = await requireUser();
   const canSchedule = hasCapability(user, "canScheduleRelease");

   const assignmentId = Number(formData.get("assignmentId"));
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   await authorizeLeadershipChange(assignmentId, projectId, user, back);

   if (!canSchedule) {
      const ownership = await getAssignmentOwnership(assignmentId);
      if (!ownership?.projectTeamId || ownership.teamLeadUserId !== user.id) fail("Not authorized.", back);
   }

   const restored = await runOrFail(back, () => cancelScheduledRelease(assignmentId, user.id));

   revalidatePath(`/admin/projects/${projectId}`);
   revalidatePath(`/resources/${restored.userId}`);
   revalidatePath("/resources");
   redirect(`${back}?releaseCancelled=1`);
}

export async function changeReleaseAction(formData: FormData) {
   const user = await requireUser();
   const canSchedule = hasCapability(user, "canScheduleRelease");

   const assignmentId = Number(formData.get("assignmentId"));
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   await authorizeLeadershipChange(assignmentId, projectId, user, back);
   const plannedReleaseDate = new Date(String(formData.get("plannedReleaseDate")));
   const releaseReason = String(formData.get("releaseReason") ?? "").trim() || null;

   if (!canSchedule) {
      const ownership = await getAssignmentOwnership(assignmentId);
      if (!ownership?.projectTeamId || ownership.teamLeadUserId !== user.id) fail("Not authorized.", back);
   }

   const changed = await runOrFail(back, () => changeReleaseDate(assignmentId, {
      plannedReleaseDate,
      releaseReason,
      changedByUserId: user.id,
   }));

   revalidatePath(`/admin/projects/${projectId}`);
   await processDueReleases([assignmentId]);
   revalidatePath(`/resources/${changed.userId}`);
   revalidatePath("/resources");
   redirect(`${back}?releaseChanged=1`);
}


// ─── Move / Team Lead change (dated, non-destructive revisions) ───

function dateField(formData: FormData, name: string): Date | null {
   const raw = String(formData.get(name) ?? "").trim();
   if (!raw) return null;
   const date = new Date(raw);
   return Number.isNaN(date.getTime()) ? null : date;
}

function afterRevision(result: RevisionResult, projectId: number, flag: string, back: string): never {
   if (result.requiresConfirmation) {
      redirect(`${back}?confirmMove=1&confirmProjectId=${projectId}&reconfirm=${result.code === "ALLOCATION_CHANGED_RECONFIRM" ? "1" : "0"}&confirmationToken=${encodeURIComponent(result.confirmationToken ?? "")}`);
   }
   revalidatePath(`/admin/projects/${projectId}`);
   if (result.assignment) {
      revalidatePath(`/admin/projects/${result.assignment.projectId}`);
      revalidatePath(`/resources/${result.assignment.userId}`);
   }
   revalidatePath("/resources");
   redirect(`${back}?${flag}=1`);
}

export async function moveResourceAction(formData: FormData) {
   const actor = await requireUser();
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   if (!hasCapability(actor, "canAssignResources") || !hasCapability(actor, "canScheduleRelease")) {
      fail("Moving a resource needs both assign and release permissions.", back);
   }
   const assignmentId = Number(formData.get("assignmentId"));
   await authorizeLeadershipChange(assignmentId, projectId, actor, back);
   const effectiveDate = dateField(formData, "effectiveDate");
   const [targetProjectRaw, targetLeadRaw] = String(formData.get("target") ?? "").split(":");
   const targetProjectId = Number(targetProjectRaw);
   const targetTeamLeadUserId = Number(targetLeadRaw);
   if (!assignmentId || !targetProjectId || !targetTeamLeadUserId || !effectiveDate) {
      fail("Choose the target project and Team Lead, and an effective date.", back);
   }
   const source = await getAssignmentOwnership(assignmentId);
   if (!source || source.projectId !== projectId) fail("Assignment not found in this project.", back);
   const allocation = String(formData.get("allocationPercentage") ?? "").trim();
   const result = await runOrFail(back, () => moveResource({
      assignmentId, targetProjectId, targetTeamLeadUserId, effectiveDate,
      allocationPercentage: allocation ? Number(allocation) : undefined,
      projectRole: String(formData.get("projectRole") ?? "").trim() || undefined,
      plannedReleaseDate: dateField(formData, "plannedReleaseDate"),
      notes: String(formData.get("notes") ?? "").trim() || null,
      actorId: actor.id,
   }));
   afterRevision(result, projectId, "moved", back);
}

export async function changeTeamLeadAction(formData: FormData) {
   const actor = await requireCapability("canEditAssignment");
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   const assignmentId = Number(formData.get("assignmentId"));
   const effectiveDate = dateField(formData, "effectiveDate");
   const targetTeamLeadUserId = Number(formData.get("targetTeamLeadUserId"));
   if (!assignmentId || !targetTeamLeadUserId || !effectiveDate) {
      fail("Choose the new Team Lead and effective date.", back);
   }
   const source = await getAssignmentOwnership(assignmentId);
   if (!source || source.projectId !== projectId) fail("Assignment not found in this project.", back);
   const result = await runOrFail(back, () => changeAssignmentTeamLead({
      assignmentId, targetTeamLeadUserId, effectiveDate,
      notes: String(formData.get("notes") ?? "").trim() || null,
      actorId: actor.id,
   }));
   afterRevision(result, projectId, "tlChanged", back);
}

export async function confirmRevisionAction(formData: FormData) {
   const actor = await requireUser();
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   const confirmationToken = String(formData.get("confirmationToken") ?? "");
   const confirmation = readAllocationConfirmation(confirmationToken);
   if (!confirmation || confirmation.kind !== "MOVE" || confirmation.actorId !== actor.id) {
      fail("Confirmation expired or changed; submit the change again.", back);
   }
   let intent: {
      mode: "MOVE" | "TEAM_LEAD_CHANGE"; assignmentId: number; targetProjectId: number; teamLeadUserId: number;
      projectRole: string | null; allocationPercentage: number; effectiveDate: string; plannedReleaseDate: string | null; notes: string | null;
   };
   try {
      intent = JSON.parse(confirmation.input);
   } catch {
      fail("Confirmation is invalid; submit the change again.", back);
   }
   const needed = intent.mode === "MOVE"
      ? hasCapability(actor, "canAssignResources") && hasCapability(actor, "canScheduleRelease")
      : hasCapability(actor, "canEditAssignment");
   if (!needed) fail("You do not have permission to confirm this change.", back);
   const result = await runOrFail(back, () => (intent.mode === "MOVE" ? moveResource : changeAssignmentTeamLead)({
      assignmentId: intent.assignmentId,
      targetProjectId: intent.targetProjectId,
      targetTeamLeadUserId: intent.teamLeadUserId,
      effectiveDate: new Date(intent.effectiveDate),
      projectRole: intent.projectRole,
      allocationPercentage: intent.allocationPercentage,
      plannedReleaseDate: intent.plannedReleaseDate ? new Date(intent.plannedReleaseDate) : null,
      notes: intent.notes,
      actorId: actor.id,
      confirmed: true,
      confirmationToken,
   }));
   afterRevision(result, projectId, intent.mode === "MOVE" ? "moved" : "tlChanged", back);
}

export async function cancelTransferAction(formData: FormData) {
   const actor = await requireCapability("canScheduleRelease");
   const projectId = Number(formData.get("projectId"));
   const back = backPath(formData, projectId);
   const assignmentId = Number(formData.get("assignmentId"));
   await authorizeLeadershipChange(assignmentId, projectId, actor, back);
   const source = await getAssignmentOwnership(assignmentId);
   if (!source || source.projectId !== projectId) fail("Assignment not found in this project.", back);
   await runOrFail(back, () => cancelScheduledTransfer(assignmentId, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   revalidatePath("/resources");
   revalidatePath(back);
   redirect(`${back}?updated=1`);
}
