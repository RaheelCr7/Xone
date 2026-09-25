import "server-only";
import { prisma } from "@/lib/prisma";
import type { AuditCategory, Prisma } from "@/generated/prisma/client";

export interface AuditParams {
  category: AuditCategory;
  actorId: number | null;
  action: string;
  targetUserId?: number | null;
  details?: string;
}

/**
 * Diagnostic telemetry: may fail without changing the completed operation.
 * Do not use for security or business-authoritative mutations.
 */
export async function logAudit(params: AuditParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        category: params.category,
        actorId: params.actorId,
        action: params.action,
        targetUserId: params.targetUserId ?? null,
        details: params.details ?? null,
      },
    });
  } catch (error) {
    console.error(`[audit] failed to log action ${params.action}`, error);
  }
}

/**
 * Operational audit: durable append-only audit required for authoritative
 * state changes. Call inside the mutation transaction when the mutation and
 * audit record must commit or fail together.
 */
export async function writeOperationalAudit(tx: Prisma.TransactionClient, params: AuditParams): Promise<void> {
  await tx.auditLog.create({
    data: {
      category: params.category,
      actorId: params.actorId,
      action: params.action,
      targetUserId: params.targetUserId ?? null,
      details: params.details ?? null,
    },
  });
}
