"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { cancelLeave, decideLeave, LeaveError, reassignLeaveApprover, submitLeave } from "@/lib/leave/leaveService";
import type { LeavePortionValue } from "@/lib/leave/leaveRules";

const PORTIONS = ["FULL_DAY", "FIRST_HALF", "SECOND_HALF"];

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

const portion = (value: FormDataEntryValue | null): LeavePortionValue => (PORTIONS.includes(String(value)) ? (String(value) as LeavePortionValue) : "FULL_DAY");

export async function submitLeaveAction(formData: FormData) {
   const user = await requireUser();
   const leaveTypeId = Number(formData.get("leaveTypeId"));
   await run("/leave", async () => {
      if (!Number.isInteger(leaveTypeId) || leaveTypeId <= 0) throw new LeaveError("Choose a leave type.");
      await submitLeave(user, {
         leaveTypeId,
         startDate: String(formData.get("startDate") ?? ""),
         endDate: String(formData.get("endDate") ?? formData.get("startDate") ?? ""),
         startPortion: portion(formData.get("startPortion")),
         endPortion: portion(formData.get("endPortion")),
         reason: String(formData.get("reason") ?? ""),
      });
   }, "submitted");
}

export async function cancelLeaveAction(formData: FormData) {
   const user = await requireUser();
   await run("/leave", () => cancelLeave(user, Number(formData.get("leaveRequestId"))), "cancelled");
}

export async function decideLeaveAction(formData: FormData) {
   const user = await requireUser();
   const decision = formData.get("decision") === "APPROVED" ? "APPROVED" : "REJECTED";
   await run("/leave/approvals", () => decideLeave(user, Number(formData.get("leaveRequestId")), decision, String(formData.get("comment") ?? "")), decision === "APPROVED" ? "approved" : "rejected");
}

export async function reassignLeaveAction(formData: FormData) {
   const user = await requireUser();
   await run("/leave/approvals", () => reassignLeaveApprover(user, Number(formData.get("leaveRequestId")), Number(formData.get("newApproverId"))), "reassigned");
}
