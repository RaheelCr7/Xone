import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { getAllRequests } from "@/lib/resourceRequests";
import { getBenchUsers } from "@/lib/resourceBench";
import { formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";
import type { DemandRequest } from "@/lib/demandView";
import NoAccess from "@/components/NoAccess";
import DemandView from "@/components/DemandView";

export default async function ResourceDemandPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewAllRequests") || hasCapability(user, "canManageRequests");
   if (!canView) return <NoAccess />;

   const [requests, bench] = await Promise.all([getAllRequests(), getBenchUsers()]);
   const benchByLevel = new Map<string, number>();
   for (const person of bench) if (person.roleName) benchByLevel.set(person.roleName, (benchByLevel.get(person.roleName) ?? 0) + 1);

   const data: DemandRequest[] = requests.map((r) => ({
      id: r.id,
      projectName: r.project.name,
      teamName: r.projectTeam?.name ?? null,
      requestedBy: r.requestedBy.fullName,
      role: r.requestedProjectRole ?? r.requiredStaffRole?.name ?? null,
      needed: r.numberOfResources,
      filled: r._count.assignments,
      allocationPercentage: r.allocationPercentage,
      from: formatCalendarDay(r.requiredFromDate),
      until: formatCalendarDay(r.requiredUntilDate),
      priority: r.priority,
      status: r.status,
      skills: r.requiredSkills.map((s) => s.skill.name),
      proposed: r.candidates.length,
      benchMatches: r.requiredStaffRole ? (benchByLevel.get(r.requiredStaffRole.name) ?? 0) : null,
   }));

   return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
         <ResourceWorkspace user={user} active="demand" />
         <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
               <h1 className="text-3xl font-bold text-ink">Resource demand</h1>
               <p className="mt-1 text-sm text-slate-500">Every request for people, how much is filled, and what needs a decision.</p>
            </div>
            <Link href="/admin/resource-demand/analytics" className="text-sm font-medium text-sky-600 hover:text-sky-800">Demand analytics →</Link>
         </div>
         <DemandView requests={data} todayIso={formatCalendarDay(localCalendarDay(new Date()))} />
      </div>
   );
}
