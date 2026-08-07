import "server-only";
import { prisma } from "@/lib/prisma";

/** Never throws — a failed audit write should never break the action it's logging. */
export async function logAudit(params: {
  actorId: number | null;
  action: string;
  targetUserId?: number | null;
  details?: string;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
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
