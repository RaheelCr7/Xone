import "server-only";
import { prisma } from "@/lib/prisma";
import type { User } from "@/generated/prisma/client";
import type { UserWithRole } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/auth";

/**
 * Walks reportsTo upward from the scorer, collecting every manager above
 * them up to and including Delivery Head. This is the generic approval
 * chain: each entry becomes one ApprovalStep, in order. Empty when the
 * scorer is Delivery Head (nobody above them — score auto-approves).
 */
export async function getApprovalChain(scorerId: number): Promise<User[]> {
  const chain: User[] = [];
  let currentId: number | null = scorerId;
  const seen = new Set<number>();

  while (true) {
    const current: Pick<User, "id" | "reportsToId"> | null = await prisma.user.findUnique({
      where: { id: currentId! },
      select: { id: true, reportsToId: true },
    });
    if (!current || current.reportsToId == null) break;
    if (seen.has(current.reportsToId)) break; // guard against a corrupted cycle
    seen.add(current.reportsToId);

    const manager: User | null = await prisma.user.findUnique({ where: { id: current.reportsToId } });
    if (!manager) break;

    chain.push(manager);
    currentId = manager.id;
  }

  return chain;
}

export async function getDirectReports(userId: number): Promise<User[]> {
  return prisma.user.findMany({
    where: { reportsToId: userId, isActive: true },
    orderBy: { fullName: "asc" },
  });
}

/** All active users under `userId` at any depth (reports, their reports, etc). */
export async function getAllDescendants(userId: number): Promise<User[]> {
  const result: User[] = [];
  let frontier = [userId];
  const visited = new Set<number>([userId]);

  while (frontier.length > 0) {
    const reports = await prisma.user.findMany({
      where: { reportsToId: { in: frontier }, isActive: true },
    });
    if (reports.length === 0) break;
    const unseen = reports.filter((user) => !visited.has(user.id));
    unseen.forEach((user) => visited.add(user.id));
    result.push(...unseen);
    frontier = unseen.map((u) => u.id);
  }

  return result;
}

/**
 * User ids this user is allowed to see full KPI-level detail for, on the
 * Dashboard. A top-of-hierarchy role (or admin) sees everyone, global
 * scope. Anyone with active direct reports sees their own reporting
 * subtree — this is role-independent: a Team Lead with Developers under
 * them gets a team Dashboard the same as a Dev Manager would. Everyone
 * else only sees themselves.
 */
export async function getVisibleScopeUserIds(user: UserWithRole): Promise<number[]> {
  if (isSuperAdmin(user) || user.role?.isTopOfHierarchy) {
    const all = await prisma.user.findMany({ select: { id: true } });
    return all.map((u) => u.id);
  }

  if (await hasActiveDirectReports(user.id)) {
    const descendants = await getAllDescendants(user.id);
    return [user.id, ...descendants.map((u) => u.id)];
  }

  return [user.id];
}

/** Does this user get a team Dashboard (vs. only their own personal view)? */
export async function hasTeamDashboard(user: UserWithRole): Promise<boolean> {
  if (isSuperAdmin(user) || user.role?.isTopOfHierarchy) return true;
  return (user.adminRole?.canViewPerformanceDetail ?? false) || (user.adminRole?.canManagePerformance ?? false);
}

/** Would deactivating this user orphan any active direct reports? */
export async function hasActiveDirectReports(userId: number): Promise<boolean> {
  const count = await prisma.user.count({ where: { reportsToId: userId, isActive: true } });
  return count > 0;
}

/**
 * True if `candidateId` is `rootId` itself or sits anywhere in `rootId`'s
 * reporting subtree. Used to block reassigning a user to report to their
 * own descendant (or themselves), which would create a cycle.
 */
export async function isSelfOrDescendant(rootId: number, candidateId: number): Promise<boolean> {
  if (rootId === candidateId) return true;
  const descendants = await getAllDescendants(rootId);
  return descendants.some((u) => u.id === candidateId);
}
