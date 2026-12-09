import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** End named leadership membership together with its capacity booking. Historical assignments stay intact. */
export async function detachProjectLeader(tx: Prisma.TransactionClient, projectId: number, userId: number, at: Date, actorId: number | null) {
   const project = await tx.project.findUniqueOrThrow({ where: { id: projectId } });
   const data: Prisma.ProjectUpdateInput = {};
   if (project.developmentManagerUserId === userId) {
      data.developmentManager = { disconnect: true };
      await tx.projectDevelopmentManagerPeriod.updateMany({ where: { projectId, userId, effectiveTo: null }, data: { effectiveTo: at } });
   }
   if (project.projectManagerUserId === userId) data.projectManager = { disconnect: true };
   if (project.deliveryManagerUserId === userId) data.deliveryManager = { disconnect: true };
   if (project.hopUserId === userId) data.hop = { disconnect: true };
   if (Object.keys(data).length) await tx.project.update({ where: { id: projectId }, data: { ...data, updatedBy: actorId } });
   // Keep teams and their assignment history; the vacant lead is visible for reassignment.
   await tx.projectTeam.updateMany({ where: { projectId, teamLeadUserId: userId, active: true }, data: { teamLeadUserId: null } });
}
