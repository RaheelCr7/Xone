/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import type { ResourceNote } from "@/generated/prisma/client";

export type { ResourceNote };

export async function getResourceNotes(userId: number) {
   return prisma.resourceNote.findMany({
      where: { userId },
      include: { author: { select: { fullName: true, username: true } } },
      orderBy: { createdAt: "desc" },
   });
}

export async function addResourceNote(data: {
   userId: number;
   authorId: number;
   note: string;
   category?: string;
}): Promise<ResourceNote> {
   const note = await prisma.$transaction(async (tx) => {
      const created = await tx.resourceNote.create({ data: {
         userId: data.userId,
         authorId: data.authorId,
         note: data.note,
         category: (data.category as any) || "GENERAL",
      } });
      await writeOperationalAudit(tx, {
      category: "USER",
      actorId: data.authorId,
      action: "RESOURCE_NOTE_ADDED",
      targetUserId: data.userId,
      details: `Note added (${data.category || "GENERAL"}): ${data.note.slice(0, 100)}`,
      });
      return created;
   });

   return note;
}

export async function removeResourceNote(noteId: number, removedByUserId: number): Promise<void> {
   await prisma.$transaction(async (tx) => {
      const note = await tx.resourceNote.delete({ where: { id: noteId } });
      await writeOperationalAudit(tx, {
         category: "USER", actorId: removedByUserId, action: "RESOURCE_NOTE_REMOVED",
         targetUserId: note.userId, details: `Note ${noteId} removed.`,
      });
   });
}
