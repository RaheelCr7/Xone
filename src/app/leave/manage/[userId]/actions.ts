"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { field, parseForm } from "@/lib/forms";
import { cancelLeave, LeaveError, recordLeaveForUser } from "@/lib/leave/leaveService";

const PORTIONS = ["FULL_DAY", "FIRST_HALF", "SECOND_HALF"] as const;

/** The page this action returns to; an unusable id falls back to the team calendar. */
function managePath(formData: FormData): string {
   const userId = Number(formData.get("userId"));
   return Number.isSafeInteger(userId) && userId > 0 ? `/leave/manage/${userId}` : "/leave/team";
}

async function run(formData: FormData, work: () => Promise<void>, doneFlag: string): Promise<never> {
   const path = managePath(formData);
   let failure: string | null = null;
   try {
      await work();
   } catch (error) {
      if (error instanceof LeaveError) failure = error.message;
      else throw error;
   }
   revalidatePath(path);
   revalidatePath("/leave");
   revalidatePath("/leave/team");
   revalidatePath("/resources");
   redirect(failure ? `${path}?error=${encodeURIComponent(failure)}` : `${path}?${doneFlag}=1`);
}

const recordLeaveSchema = z.object({
   userId: field.id("Choose who is going on leave."),
   leaveTypeId: field.id("Choose a leave type."),
   startDate: z.string().default(""),
   endDate: field.optionalText(),
   startPortion: field.oneOfOr(PORTIONS, "FULL_DAY"),
   endPortion: field.oneOfOr(PORTIONS, "FULL_DAY"),
   note: z.string().default(""),
});

/** A leave manager records approved leave for someone else (permission and visibility are checked by the service). */
export async function recordLeaveAction(formData: FormData) {
   const actor = await requireUser();
   await run(formData, async () => {
      const parsed = parseForm(recordLeaveSchema, formData);
      if (!parsed.ok) throw new LeaveError(parsed.error);
      const { userId, leaveTypeId, startDate, endDate, startPortion, endPortion, note } = parsed.data;
      await recordLeaveForUser(actor, { userId, leaveTypeId, startDate, endDate: endDate ?? startDate, startPortion, endPortion, reason: note });
   }, "recorded");
}

const cancelSchema = z.object({ userId: field.id("Employee not found."), leaveRequestId: field.id("That leave request could not be found.") });

export async function cancelManagedLeaveAction(formData: FormData) {
   const actor = await requireUser();
   await run(formData, async () => {
      const parsed = parseForm(cancelSchema, formData);
      if (!parsed.ok) throw new LeaveError(parsed.error);
      await cancelLeave(actor, parsed.data.leaveRequestId);
   }, "cancelled");
}
