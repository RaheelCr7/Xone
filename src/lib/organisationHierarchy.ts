import { canAssignStaffRole } from "@/lib/staffRoleAccess";
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasCapability, isSuperAdmin, type UserWithRole } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { validateReportingParent, type OrganisationData } from "@/lib/organisationHierarchyCore";
import { sortStaffRoles } from "@/lib/staffRoleHierarchy";

export class OrganisationHierarchyError extends Error {}
export function canViewOrganisationHierarchy(actor: UserWithRole): boolean {
   return isSuperAdmin(actor) || hasCapability(actor, "canManageUsers") || hasCapability(actor, "canManageDepartments");
}
function requireHierarchyEditor(actor: UserWithRole) {
   if (!isSuperAdmin(actor)) throw new OrganisationHierarchyError("Only Super Admin can change the organisation hierarchy here.");
}
export async function getOrganisationHierarchy(actor: UserWithRole): Promise<OrganisationData> {
   if (!canViewOrganisationHierarchy(actor)) throw new OrganisationHierarchyError("You do not have permission to view the organisation hierarchy.");
   const [people, departments, roles] = await Promise.all([
      prisma.user.findMany({ select: { id: true, fullName: true, jobTitle: true, roleId: true, departmentId: true, reportsToId: true, isActive: true, isSuspended: true, isSuperAdmin: true,
         role: { select: { name: true, isTopOfHierarchy: true } } }, orderBy: { fullName: "asc" } }),
      prisma.department.findMany({ select: { id: true, name: true, hodId: true, active: true, hod: { select: { fullName: true } } }, orderBy: { name: "asc" } }),
      prisma.role.findMany({ select: { id: true, name: true, departmentId: true, isTopOfHierarchy: true, hierarchyOrder: true }, orderBy: { name: "asc" } }),
   ]);
   return {
      people: people.map((p) => ({ id: p.id, name: p.fullName, title: p.jobTitle ?? "", roleId: p.roleId, roleName: p.role?.name ?? "No employee role", topLevel: p.role?.isTopOfHierarchy ?? false, departmentId: p.departmentId, reportsToId: p.reportsToId, active: p.isActive, suspended: p.isSuspended, systemAdmin: p.isSuperAdmin })),
      departments: departments.map((d) => ({ id: d.id, name: d.name, headId: d.hodId, headName: d.hod?.fullName ?? null, active: d.active })),
      roles: sortStaffRoles(roles).map((r) => ({ id: r.id, name: r.name, departmentId: r.departmentId, topLevel: r.isTopOfHierarchy, hierarchyOrder: r.hierarchyOrder })), canEdit: isSuperAdmin(actor),
   };
}

const optionalId = z.preprocess((v) => v === "" || v == null ? null : v, z.coerce.number().int().positive().nullable());
const reportingSchema = z.object({ employeeId: z.coerce.number().int().positive(), roleId: z.coerce.number().int().positive(), departmentId: optionalId, reportsToId: optionalId, jobTitle: z.string().trim().max(120).default("") });
export async function saveOrganisationReporting(actor: UserWithRole, input: unknown): Promise<void> {
   requireHierarchyEditor(actor);
   const data = reportingSchema.parse(input);
   await prisma.$transaction(async (tx) => {
      const [employee, role, department, manager, edges] = await Promise.all([
         tx.user.findUnique({ where: { id: data.employeeId }, select: { id: true, isActive: true, isSuspended: true, isSuperAdmin: true, reportsToId: true, roleId: true, departmentId: true, jobTitle: true } }),
         tx.role.findUnique({ where: { id: data.roleId } }),
         data.departmentId ? tx.department.findUnique({ where: { id: data.departmentId } }) : null,
         data.reportsToId ? tx.user.findUnique({ where: { id: data.reportsToId }, select: { isActive: true, isSuspended: true, isSuperAdmin: true } }) : null,
         tx.user.findMany({ select: { id: true, reportsToId: true } }),
      ]);
      if (!employee || !employee.isActive || employee.isSuspended) throw new OrganisationHierarchyError("Choose an active, non-suspended employee.");
      if (employee.isSuperAdmin) throw new OrganisationHierarchyError("Super Admin accounts sit outside the business hierarchy.");
      if (!role) throw new OrganisationHierarchyError("Choose a valid employee role.");
      if (role.id !== employee.roleId && !canAssignStaffRole(actor, role)) throw new OrganisationHierarchyError("Permission to manage employee roles is required to assign a role with elevated access.");
      if (!department?.active) throw new OrganisationHierarchyError("Choose an active department.");
      if (role.departmentId !== null && role.departmentId !== department.id) throw new OrganisationHierarchyError("This employee role belongs to another department. Choose its department or a different role.");
      if (role.isTopOfHierarchy && data.reportsToId !== null) throw new OrganisationHierarchyError("A top-level employee role cannot report to a manager.");
      if (!role.isTopOfHierarchy && !manager) throw new OrganisationHierarchyError("Choose who this employee reports to.");
      if (manager && (!manager.isActive || manager.isSuspended || manager.isSuperAdmin)) throw new OrganisationHierarchyError("Choose an active business manager. Super Admin accounts sit outside reporting lines.");
      try { validateReportingParent(edges, employee.id, data.reportsToId); } catch (error) { throw new OrganisationHierarchyError(error instanceof Error ? error.message : "Invalid reporting chain."); }
      await tx.user.update({ where: { id: employee.id }, data: { roleId: role.id, departmentId: department.id, reportsToId: data.reportsToId, jobTitle: data.jobTitle || null } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, targetUserId: employee.id, action: "ORGANISATION_REPORTING_UPDATED", details: JSON.stringify({ before: { reportsToId: employee.reportsToId, roleId: employee.roleId, departmentId: employee.departmentId, jobTitle: employee.jobTitle }, after: data }) });
   }, { isolationLevel: "Serializable" });
}

