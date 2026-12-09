import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { userRef } from "@/lib/selects";
import { LeadershipRuleError } from "@/lib/projectLeadershipRules";

const eligibleProjectManager = {
   isActive: true,
   isSuspended: false,
   isSuperAdmin: false,
   department: { name: "Project Management", active: true },
} satisfies Prisma.UserWhereInput;

export async function listProjectManagers() {
   return prisma.user.findMany({
      where: eligibleProjectManager,
      select: userRef,
      orderBy: { fullName: "asc" },
   });
}

export async function assertEligibleProjectManager(tx: Prisma.TransactionClient, userId: number) {
   if (!Number.isSafeInteger(userId) || userId <= 0) throw new LeadershipRuleError("Choose a valid Project Manager.");
   const candidate = await tx.user.findFirst({ where: { ...eligibleProjectManager, id: userId }, select: { id: true } });
   if (!candidate) throw new LeadershipRuleError("The Project Manager must be an active resource in the Project Management department.");
}
