import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
export default async function LegacyPermissionRolesPage() {
   await requireCapability("canManageStaffRoles");
   redirect("/admin/roles");
}
