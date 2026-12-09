import "server-only";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { canViewResourceUser } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

export function hasEmployeeProfilePermission(actor: UserWithRole): boolean {
   return hasCapability(actor, "canManageUsers") || hasCapability(actor, "canViewEmployeeProfiles");
}
/** Read access does not grant employee editing, permission management, or private HR records. */
export async function getAuthorizedEmployeeProfile(actor: UserWithRole, employeeId: number) {
   if (!Number.isSafeInteger(employeeId) || employeeId <= 0 || !hasEmployeeProfilePermission(actor)) return null;
   if (!hasCapability(actor, "canManageUsers") && !(await canViewResourceUser(actor, employeeId))) return null;
   return prisma.user.findUnique({ where: { id: employeeId }, select: {
      id: true, fullName: true, jobTitle: true, employeeNo: true, email: true, phoneNumber: true,
      joiningDate: true, employmentType: true, isActive: true, isSuspended: true,
      role: { select: { name: true } }, department: { select: { name: true } },
      reportsTo: { select: { id: true, fullName: true } },
   } });
}
