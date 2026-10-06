"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";

export async function setUnitHeadAction(formData: FormData) {
   const actor = await requireCapability("canManageDepartments");
   const unitId = Number(formData.get("unitId"));
   const headRaw = String(formData.get("headUserId") ?? "").trim();
   const headUserId = headRaw ? Number(headRaw) : null;
   const back = `/admin/units/${unitId}`;

   if (headUserId !== null) {
      const candidate = await prisma.user.findUnique({ where: { id: headUserId }, select: { isActive: true, isSuspended: true } });
      if (!candidate || !candidate.isActive || candidate.isSuspended) redirect(`${back}?error=${encodeURIComponent("The head must be an active, non-suspended user.")}`);
   }

   await prisma.$transaction(async (tx) => {
      const before = await tx.unit.findUnique({ where: { id: unitId }, select: { name: true, headUserId: true } });
      if (!before) throw new Error("Unit not found.");
      await tx.unit.update({ where: { id: unitId }, data: { headUserId } });
      if (before.headUserId !== headUserId) {
         await writeOperationalAudit(tx, {
            category: "ADMIN", actorId: actor.id, action: "UNIT_HEAD_CHANGED", targetUserId: headUserId ?? undefined,
            details: `Unit "${before.name}" (#${unitId}) head: ${JSON.stringify({ before: before.headUserId, after: headUserId })}`,
         });
      }
   });

   revalidatePath("/admin/units");
   revalidatePath(back);
   redirect(back);
}
