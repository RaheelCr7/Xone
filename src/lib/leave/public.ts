import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
/**
 * F3 — public, authorized Leave contract for AI and other composition layers.
 * Read-only. Every result is limited to what `getLeaveScope` allows and NEVER contains a reason
 * (nor the leave type: consumers get dates and portion only).
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { authorizeLeaveTargets, getLeaveScope } from "@/lib/leave/visibility";
import { listApprovedLeave, resolveUserAvailabilities, type AvailabilityStatus } from "@/lib/leave/availability";
import { addCalendarDays, formatCalendarDay, formatLeaveRange, localCalendarDay, parseCalendarDay } from "@/lib/leave/leaveRules";

export interface AuthorizedAvailability {
   userId: number;
   fullName: string;
   date: string;
   status: AvailabilityStatus;
   nextApprovedLeave: string | null;
}

async function names(ids: number[]): Promise<Map<number, string>> {
   const users = await withAutomaticRelations(await prisma.user.findMany({ where: { id: { in: ids } }, select: userRef }));
   return new Map(users.map((user) => [user.id, user.fullName]));
}

const asDay = (input?: string): Date => (input ? parseCalendarDay(input) : localCalendarDay());

/** "Is X available on <date>?" — null when the actor may not see X. */
export async function getAuthorizedAvailability(actor: UserWithRole, userId: number, date?: string): Promise<AuthorizedAvailability | null> {
   const allowed = await authorizeLeaveTargets(actor, [userId]);
   if (allowed.length === 0) return null;
   const day = asDay(date);
   const [map, nameMap] = await Promise.all([resolveUserAvailabilities([userId], day), names([userId])]);
   const entry = map.get(userId);
   if (!entry) return null;
   return {
      userId, fullName: nameMap.get(userId) ?? `User ${userId}`, date: formatCalendarDay(day), status: entry.status,
      nextApprovedLeave: entry.nextApprovedLeave ? formatLeaveRange({ startDate: entry.nextApprovedLeave.startDate, endDate: entry.nextApprovedLeave.endDate, startPortion: entry.nextApprovedLeave.startPortion, endPortion: "FULL_DAY" }) : null,
   };
}

export interface AuthorizedLeaveSpan { userId: number; fullName: string; when: string; startDate: string; endDate: string }

/** Approved leave in [from, to] for people the actor may see; optionally limited to one project's resources. */
export async function listAuthorizedLeaveInRange(actor: UserWithRole, params: { from?: string; to?: string; projectId?: number; limit?: number }): Promise<AuthorizedLeaveSpan[]> {
   const from = asDay(params.from);
   const to = params.to ? parseCalendarDay(params.to) : addCalendarDays(from, 7);
   const scope = await getLeaveScope(actor);
   let candidates: number[];
   if (params.projectId) {
      const rows = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({ where: { projectId: params.projectId, status: { not: "CANCELLED" } }, select: { userId: true } }));
      candidates = [...new Set(rows.map((row) => row.userId))];
   } else if (scope.orgWide) {
      candidates = (await withAutomaticRelations(await prisma.user.findMany({ where: { isActive: true }, select: { id: true } }))).map((user) => user.id);
   } else {
      candidates = [...scope.relations.keys()];
   }
   const allowed = scope.orgWide ? candidates : candidates.filter((id) => scope.relations.has(id));
   const spans = await listApprovedLeave(allowed.slice(0, 2000), from, to);
   const nameMap = await names([...new Set(spans.map((span) => span.userId))]);
   return spans.slice(0, params.limit ?? 50).map((span) => ({
      userId: span.userId, fullName: nameMap.get(span.userId) ?? `User ${span.userId}`, when: formatLeaveRange(span),
      startDate: formatCalendarDay(span.startDate), endDate: formatCalendarDay(span.endDate),
   }));
}

/** The actor's own upcoming leave, including pending requests (their own data). */
export async function getMyUpcomingLeave(actor: UserWithRole): Promise<{ when: string; status: string }[]> {
   const rows = await prisma.leaveRequest.findMany({
      where: { userId: actor.id, status: { in: ["PENDING", "APPROVED"] }, endDate: { gte: localCalendarDay() } },
      orderBy: { startDate: "asc" }, take: 20,
      select: { startDate: true, endDate: true, startPortion: true, endPortion: true, status: true },
   });
   return rows.map((row) => ({ when: formatLeaveRange(row), status: row.status.toLowerCase() }));
}

/** Resolve a person by exact-ish name among people the actor may see. */
export async function findAuthorizedUserByName(actor: UserWithRole, name: string): Promise<{ id: number; fullName: string }[]> {
   const scope = await getLeaveScope(actor);
   const matches = await withAutomaticRelations(await prisma.user.findMany({
      where: { isActive: true, fullName: { contains: name.trim() }, ...(scope.orgWide ? {} : { id: { in: [...scope.relations.keys()] } }) },
      select: userRef, take: 5,
   }));
   return matches;
}
