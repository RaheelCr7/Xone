"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { addHoliday, LeaveError, removeHoliday } from "@/lib/leave/leaveService";

async function run(work: () => Promise<void>, flag: string): Promise<never> {
   let failure: string | null = null;
   try { await work(); } catch (error) { if (error instanceof LeaveError) failure = error.message; else throw error; }
   revalidatePath("/admin/holidays");
   revalidatePath("/leave");
   redirect(failure ? `/admin/holidays?error=${encodeURIComponent(failure)}` : `/admin/holidays?${flag}=1`);
}

export async function addHolidayAction(formData: FormData) {
   const user = await requireCapability("canManageLeaveTypes");
   await run(() => addHoliday(user, { date: String(formData.get("date") ?? ""), name: String(formData.get("name") ?? "") }), "added");
}

export async function removeHolidayAction(formData: FormData) {
   const user = await requireCapability("canManageLeaveTypes");
   await run(() => removeHoliday(user, Number(formData.get("id"))), "removed");
}
