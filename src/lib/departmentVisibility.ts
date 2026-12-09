import type { UserWithRole } from "@/lib/auth";
/** Scope is independent of editing permission, and a missing department never means all departments. */
export function departmentVisibility(actor: Pick<UserWithRole, "isSuperAdmin" | "role" | "departmentId">): number[] | null {
   if (actor.isSuperAdmin || actor.role?.canViewAllDepartments) return null;
   return actor.role?.canViewDepartments && actor.departmentId != null ? [actor.departmentId] : [];
}
export function canOpenDepartment(actor: Pick<UserWithRole, "isSuperAdmin" | "role" | "departmentId">, departmentId: number): boolean {
   const scope = departmentVisibility(actor);
   return scope === null || scope.includes(departmentId);
}
