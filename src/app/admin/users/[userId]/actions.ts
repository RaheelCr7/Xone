"use server";

import { userRef } from "@/lib/selects";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";

function fail(userId: number, message: string): never {
  redirect(`/admin/users/${userId}?error=${encodeURIComponent(message)}`);
}

/**
 * Replaces the full UserProjectScope override set for a person. An empty selection clears the
 * override entirely, returning them to the org-wide default. Only meaningful for someone who
 * holds a capability that normally grants an org-wide default (canViewAllResources /
 * canManagePerformance) -- the page only shows this control in that case, but the action itself
 * doesn't need to re-check that, since narrowing access is never harmful even if shown.
 */
export async function updateUserProjectScopeAction(formData: FormData) {
  const admin = await requireCapability("canManageUsers");
  const userId = Number(formData.get("userId"));

  const target = await prisma.user.findUnique({ where: { id: userId }, select: userRef });
  if (!target) fail(userId, "User not found.");

  const projectIds = formData.getAll("projectId").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);

  await prisma.$transaction(async (tx) => {
    await tx.userProjectScope.deleteMany({ where: { userId } });
    if (projectIds.length > 0) {
      await tx.userProjectScope.createMany({
        data: projectIds.map((projectId) => ({ userId, projectId, createdByUserId: admin.id })),
        skipDuplicates: true,
      });
    }
    await writeOperationalAudit(tx, {
      category: "ADMIN", actorId: admin.id, action: "USER_PROJECT_SCOPE_CHANGED", targetUserId: userId,
      details: projectIds.length > 0
        ? `Restricted ${target.fullName}'s access to ${projectIds.length} project(s).`
        : `Cleared ${target.fullName}'s project-access restriction (back to org-wide default).`,
    });
  });

  revalidatePath(`/admin/users/${userId}`);
  redirect(`/admin/users/${userId}`);
}
