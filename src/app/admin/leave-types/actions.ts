"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { createLeaveType, LeaveError, setLeaveTypeActive, updateLeaveType } from "@/lib/leave/leaveService";

async function run(work: () => Promise<void>, flag: string): Promise<never> {
   let failure: string | null = null;
   try { await work(); } catch (error) { if (error instanceof LeaveError) failure = error.message; else throw error; }
   revalidatePath("/admin/leave-types");
   redirect(failure ? `/admin/leave-types?error=${encodeURIComponent(failure)}` : `/admin/leave-types?${flag}=1`);
}

const fields = (formData: FormData) => ({
   code: String(formData.get("code") ?? ""), name: String(formData.get("name") ?? ""),
   paid: formData.get("paid") === "on" || formData.get("paid") === "true", displayOrder: Number(formData.get("displayOrder") ?? 0),
   annualAllowanceDays: String(formData.get("annualAllowanceDays") ?? "").trim() === "" ? null : Number(formData.get("annualAllowanceDays")),
});

export async function createLeaveTypeAction(formData: FormData) {
   const user = await requireCapability("canManageLeaveTypes");
   await run(async () => { await createLeaveType(user, fields(formData)); }, "created");
}

export async function updateLeaveTypeAction(formData: FormData) {
   const user = await requireCapability("canManageLeaveTypes");
   await run(() => updateLeaveType(user, Number(formData.get("id")), fields(formData)), "updated");
}

export async function setLeaveTypeActiveAction(formData: FormData) {
   const user = await requireCapability("canManageLeaveTypes");
   await run(() => setLeaveTypeActive(user, Number(formData.get("id")), formData.get("active") === "true"), "updated");
}
