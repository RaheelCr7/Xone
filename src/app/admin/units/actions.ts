"use server";
import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
/** Legacy unit actions now take administrators to the department structure. */
export async function setUnitHeadAction() {
   await requireCapability("canManageDepartments");
   redirect("/admin/departments");
}
