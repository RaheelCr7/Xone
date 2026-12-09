"use server";
import { requireCapability } from "@/lib/auth";
import { redirect } from "next/navigation";

// Old bookmarks/forms must not recreate the retired, separate role system.
async function staffRolesOnly() {
   await requireCapability("canManageStaffRoles");
   redirect("/admin/roles");
}
export async function createAdminRoleAction(formData: FormData) { void formData; return staffRolesOnly(); }
export async function updateAdminRoleAction(formData: FormData) { void formData; return staffRolesOnly(); }
export async function deleteAdminRoleAction(formData: FormData) { void formData; return staffRolesOnly(); }
export async function assignPermissionRoleAction(formData: FormData) { void formData; return staffRolesOnly(); }
