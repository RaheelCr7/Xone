import { CAPABILITY_KEYS, type AdminCapability } from "@/lib/capabilities";
type Permissions = Partial<Record<AdminCapability, boolean>>;
/** Assigning a role with elevated access requires permission to manage staff-role permissions. */
export function canAssignStaffRole(actor: { isSuperAdmin?: boolean; role?: Permissions | null }, role: Permissions & { isTopOfHierarchy?: boolean }): boolean {
   return actor.isSuperAdmin === true || actor.role?.canManageStaffRoles === true || (!role.isTopOfHierarchy && !CAPABILITY_KEYS.some(key => role[key]));
}
