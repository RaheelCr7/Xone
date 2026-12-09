import "server-only";
import { prisma } from "@/lib/prisma";
import { DomainError } from "@/lib/errors";
import { writeOperationalAudit } from "@/lib/auditLog";

/** Change only the department head; department settings and employee reporting remain intact. */
export async function changeDepartmentHead(departmentId: number, hodId: number | null, actorId: number) {
   if (!Number.isSafeInteger(departmentId) || departmentId <= 0) throw new DomainError("Choose a valid department.");
   if (hodId !== null && (!Number.isSafeInteger(hodId) || hodId <= 0)) throw new DomainError("Choose a valid head of department.");
   return prisma.$transaction(async tx => {
      const before = await tx.department.findUnique({ where: { id: departmentId } });
      if (!before) throw new DomainError("Department not found.");
      if (hodId !== null) {
         const candidate = await tx.user.findUnique({ where: { id: hodId }, select: { isActive: true, isSuspended: true } });
         if (!candidate?.isActive || candidate.isSuspended) throw new DomainError("The head must be an active, non-suspended person.");
      }
      if (before.hodId === hodId) return before;
      const updated = await tx.department.update({ where: { id: departmentId }, data: { hodId } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId, targetUserId: hodId ?? undefined, action: before.hodId === null ? "DEPARTMENT_HOD_ASSIGNED" : "DEPARTMENT_HOD_CHANGED", details: JSON.stringify({ departmentId, name: before.name, before: before.hodId, after: hodId }) });
      return updated;
   }, { isolationLevel: "Serializable" });
}
