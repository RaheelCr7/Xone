/**
 * F4 — organization operations snapshot for Management. Each part reports its own availability so an unavailable
 * module is shown as "Unavailable", never as a healthy zero.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { resolveEffectiveResourceContexts } from "@/lib/resource/effectiveContext";
import { getProjectReadiness } from "@/lib/project/readiness";
import { getLeaveOverlay } from "@/lib/leave/resourceOverlay";
import { available, type ModuleAvailability } from "@/lib/insights/availability";

export interface OperationsSnapshot {
   shared: ModuleAvailability<{ shared: number; bench: number; singleProject: number }>;
   leave: ModuleAvailability<{ onLeaveToday: number; partialToday: number; startingSoon: number }>;
   readiness: ModuleAvailability<{ projects: number; blocked: number; missingTeamLeadAssignments: number }>;
}

export async function getOperationsSnapshot(now: Date = new Date()): Promise<OperationsSnapshot> {
   const staff = await prisma.user.findMany({ where: { isActive: true, roleId: { not: null } }, select: { id: true } });
   const ids = staff.map((user) => user.id);
   const [shared, leave, readiness] = await Promise.all([
      available(async () => {
         const contexts = await resolveEffectiveResourceContexts(ids, now);
         let sharedCount = 0, bench = 0, single = 0;
         for (const context of contexts.values()) { if (context.isBench) bench++; else if (context.isShared) sharedCount++; else single++; }
         return { shared: sharedCount, bench, singleProject: single };
      }, "Resource allocation state could not be loaded."),
      available(async () => {
         const overlay = await getLeaveOverlay(ids);
         const entries = [...overlay.values()];
         return {
            onLeaveToday: entries.filter((entry) => entry.status === "ON_LEAVE").length,
            partialToday: entries.filter((entry) => entry.status === "PARTIAL").length,
            startingSoon: entries.filter((entry) => entry.upcoming !== null).length,
         };
      }, "Leave availability could not be loaded."),
      available(async () => {
         const rows = await getProjectReadiness(undefined, now);
         return { projects: rows.length, blocked: rows.filter((row) => row.state === "BLOCKED").length, missingTeamLeadAssignments: rows.reduce((sum, row) => sum + row.missingTeamLeadAssignments, 0) };
      }, "Project readiness could not be loaded."),
   ]);
   return { shared, leave, readiness };
}
