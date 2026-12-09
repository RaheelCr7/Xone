import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { canViewPmo, pmoProjectScope } from "@/lib/resource/pmoWorkspace";
import { parseCalendarDay } from "@/lib/leave/leaveRules";
import { writeOperationalAudit } from "@/lib/auditLog";

const base = { projectId: z.coerce.number().int().positive(), id: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number().int().positive().optional()), title: z.string().trim().min(1).max(200) };
const milestoneSchema = z.object({ ...base, dueDate: z.string().transform((value, ctx) => { try { return parseCalendarDay(value); } catch { ctx.addIssue({ code: "custom", message: "Choose a valid due date." }); return z.NEVER; } }), status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]) });
const riskSchema = z.object({ ...base, severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]), status: z.enum(["OPEN", "MITIGATED", "CLOSED"]), mitigation: z.string().trim().max(4000).default("") });

export async function assertPmoProjectAccess(actor: UserWithRole, projectId: number, edit = false): Promise<void> {
   if (!Number.isSafeInteger(projectId) || projectId <= 0 || !canViewPmo(actor) || (edit && !hasCapability(actor, "canEditProjects"))) throw new Error("You do not have access to this project action.");
   const ids = await pmoProjectScope(actor);
   if (ids !== null && !ids.includes(projectId)) throw new Error("You do not have access to this project.");
}

export async function getPmoProjectTracking(actor: UserWithRole, projectId: number) {
   await assertPmoProjectAccess(actor, projectId);
   return prisma.project.findUnique({ where: { id: projectId }, select: {
      id: true, name: true, projectCode: true, status: true, unit: { select: { name: true } },
      milestones: { orderBy: { dueDate: "asc" } }, risks: { orderBy: { createdAt: "desc" } },
   } });
}

export async function savePmoMilestone(actor: UserWithRole, input: unknown) {
   const data = milestoneSchema.parse(input);
   await assertPmoProjectAccess(actor, data.projectId, true);
   const { id, ...fields } = data;
   return prisma.$transaction(async (tx) => {
      await tx.project.findUniqueOrThrow({ where: { id: data.projectId }, select: { id: true } });
      if (id) await tx.projectMilestone.findFirstOrThrow({ where: { id, projectId: data.projectId }, select: { id: true } });
      const record = id ? await tx.projectMilestone.update({ where: { id }, data: fields }) : await tx.projectMilestone.create({ data: { ...fields, createdByUserId: actor.id } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: id ? "PROJECT_MILESTONE_UPDATED" : "PROJECT_MILESTONE_CREATED", details: JSON.stringify({ projectId: data.projectId, milestoneId: record.id, status: data.status }) });
      return record;
   });
}

export async function savePmoRisk(actor: UserWithRole, input: unknown) {
   const data = riskSchema.parse(input);
   await assertPmoProjectAccess(actor, data.projectId, true);
   const { id, ...fields } = data;
   return prisma.$transaction(async (tx) => {
      await tx.project.findUniqueOrThrow({ where: { id: data.projectId }, select: { id: true } });
      if (id) await tx.projectRisk.findFirstOrThrow({ where: { id, projectId: data.projectId }, select: { id: true } });
      const record = id ? await tx.projectRisk.update({ where: { id }, data: fields }) : await tx.projectRisk.create({ data: { ...fields, createdByUserId: actor.id } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: id ? "PROJECT_RISK_UPDATED" : "PROJECT_RISK_CREATED", details: JSON.stringify({ projectId: data.projectId, riskId: record.id, status: data.status, severity: data.severity }) });
      return record;
   });
}
