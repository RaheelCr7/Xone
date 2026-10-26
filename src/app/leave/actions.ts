"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { field, parseForm } from "@/lib/forms";
import { cancelLeave, decideLeave, LeaveError, reassignLeaveApprover, submitLeave } from "@/lib/leave/leaveService";

const PORTIONS = ["FULL_DAY", "FIRST_HALF", "SECOND_HALF"] as const;

async function run(path: string, work: () => Promise<void>, doneFlag: string): Promise<never> {
   let failure: string | null = null;
   try {
      await work();
   } catch (error) {
      if (error instanceof LeaveError) failure = error.message;
      else throw error;
   }
   revalidatePath("/leave");
   revalidatePath("/leave/approvals");
   redirect(failure ? `${path}?error=${encodeURIComponent(failure)}` : `${path}?${doneFlag}=1`);
}

const submitLeaveSchema = z.object({
   leaveTypeId: field.id("Choose a leave type."),
   startDate: z.string().default(""),
   endDate: field.optionalText(),
   startPortion: field.oneOfOr(PORTIONS, "FULL_DAY"),
   endPortion: field.oneOfOr(PORTIONS, "FULL_DAY"),
   reason: z.string().default(""),
});

export async function submitLeaveAction(formData: FormData) {
   const user = await requireUser();
   await run("/leave", async () => {
      const parsed = parseForm(submitLeaveSchema, formData);
      if (!parsed.ok) throw new LeaveError(parsed.error);
      const { leaveTypeId, startDate, endDate, startPortion, endPortion, reason } = parsed.data;
      // Date validity and ordering are rules of the leave service, which reports them as LeaveError.
      await submitLeave(user, { leaveTypeId, startDate, endDate: endDate ?? startDate, startPortion, endPortion, reason });
   }, "submitted");
}

const requestIdSchema = z.object({ leaveRequestId: field.id("That leave request could not be found.") });

export async function cancelLeaveAction(formData: FormData) {
   const user = await requireUser();
   await run("/leave", async () => {
      const parsed = parseForm(requestIdSchema, formData);
      if (!parsed.ok) throw new LeaveError(parsed.error);
      await cancelLeave(user, parsed.data.leaveRequestId);
   }, "cancelled");
}

const decideSchema = requestIdSchema.extend({
   decision: field.oneOfOr(["APPROVED", "REJECTED"], "REJECTED"),
   comment: z.string().default(""),
});

export async function decideLeaveAction(formData: FormData) {
   const user = await requireUser();
   const decision = formData.get("decision") === "APPROVED" ? "APPROVED" : "REJECTED";
   await run("/leave/approvals", async () => {
      const parsed = parseForm(decideSchema, formData);
      if (!parsed.ok) throw new LeaveError(parsed.error);
      await decideLeave(user, parsed.data.leaveRequestId, parsed.data.decision, parsed.data.comment);
   }, decision === "APPROVED" ? "approved" : "rejected");
}

const reassignSchema = requestIdSchema.extend({ newApproverId: field.id("Choose who should approve this request.") });

export async function reassignLeaveAction(formData: FormData) {
   const user = await requireUser();
   await run("/leave/approvals", async () => {
      const parsed = parseForm(reassignSchema, formData);
      if (!parsed.ok) throw new LeaveError(parsed.error);
      await reassignLeaveApprover(user, parsed.data.leaveRequestId, parsed.data.newApproverId);
   }, "reassigned");
}
