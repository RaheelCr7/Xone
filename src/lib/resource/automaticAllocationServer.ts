import "server-only";
import { prisma } from "@/lib/prisma";
import { projectReleaseBoundary } from "./releaseDates";
import { automaticShare, shareDate } from "./automaticAllocation";

const shareFields = { project: { select: { expectedEndDate: true } }, id: true, userId: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true } as const;

/** Read-time shares stay correct when a future assignment starts or a release date passes. */
export async function withAutomaticShares<T extends { id: number; allocationPercentage: number }>(rows: T[], at?: Date): Promise<T[]> {
   if (!rows.length) return rows;
   const selected = await prisma.projectResourceAssignment.findMany({ select: shareFields, where: { id: { in: rows.map(a => a.id) } } });
   if (!selected.length) return rows;
   const all = await prisma.projectResourceAssignment.findMany({ select: shareFields, where: { userId: { in: [...new Set(selected.map(a => a.userId))] }, status: { not: "CANCELLED" } } });
   const resolve = (row: (typeof selected)[number]) => ({ ...row, plannedReleaseDate: projectReleaseBoundary(row.plannedReleaseDate, row.project?.expectedEndDate ?? null) });
   const byId = new Map(selected.map(a => [a.id, resolve(a)]));
   const byUser = new Map<number, typeof all>();
   for (const booking of all) {
      const list = byUser.get(booking.userId) ?? [];
      list.push(resolve(booking)); byUser.set(booking.userId, list);
   }
   const now = new Date();
   return rows.map(row => {
      const booking = byId.get(row.id);
      return booking ? { ...row, ...("plannedReleaseDate" in row ? { plannedReleaseDate: booking.plannedReleaseDate } : {}), allocationPercentage: automaticShare(booking, byUser.get(booking.userId) ?? [], shareDate(booking, at ?? now)) } : row;
   });
}

/** Apply the same calculation to nested project/user query results used by charts and lists. */
export async function withAutomaticRelations<T>(input: T | PromiseLike<T>, at?: Date): Promise<T> {
   const value = await input;
   const found: { id: number; allocationPercentage: number }[] = [];
   function visit(node: unknown) {
      if (!node || typeof node !== "object" || node instanceof Date) return;
      if (Array.isArray(node)) { node.forEach(visit); return; }
      const record = node as Record<string, unknown>;
      if (typeof record.id === "number" && typeof record.allocationPercentage === "number" && !("numberOfResources" in record)) found.push(record as { id: number; allocationPercentage: number });
      Object.values(record).forEach(visit);
   }
   visit(value);
   if (!found.length) return value;
   const adjusted = await withAutomaticShares(found, at);
   const normalized = new Map(adjusted.map(row => [row.id, row]));
   for (const row of found) Object.assign(row, normalized.get(row.id) ?? {});
   return value;
}
