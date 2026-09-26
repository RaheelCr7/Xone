import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getProjectViewForActor } from "@/lib/projectAccess";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import { getProjectReadiness } from "@/lib/project/readiness";
import { getLeaveOverlay } from "@/lib/leave/resourceOverlay";
import { LeaveOverlayBadge } from "@/app/leave/LeaveBits";
import NoAccess from "@/components/NoAccess";

const STATUS_LABEL: Record<string, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   RELEASE_SCHEDULED: "Release Scheduled",
   RELEASED: "Released",
};

export default async function ProjectViewPage({ params }: { params: Promise<{ projectId: string }> }) {
   const user = await requireUser();
   const { projectId } = await params;
   const view = await getProjectViewForActor(user, Number(projectId));
   if (!view) return <NoAccess title="Page not found" message="This page doesn't exist, or you don't have access to it." />;

   const { scope, project, assignments } = view;
   const readiness = scope.selfOnly ? null : (await getProjectReadiness(project.id).catch(() => []))[0] ?? null;
   const overlay = scope.selfOnly ? new Map() : await getLeaveOverlay([...new Set(assignments.map((a) => a.userId))]).catch(() => new Map());
   const heading = scope.fullProject ? "Resources" : scope.teamScope ? "Resources in your team" : "My assignment";

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <Link href="/resources/my-projects" className="text-sm font-medium text-sky-600 hover:text-sky-800">&larr; My projects</Link>
         <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-[#16213e]">{project.name}</h1>
               <p className="mt-1 text-sm text-slate-500"><span className="font-mono">{project.projectCode}</span>{project.clientName && <span> &middot; {project.clientName}</span>}</p>
            </div>
            <Badge variant={project.status === "ACTIVE" ? "success" : "neutral"}>{project.status}</Badge>
         </div>

         {readiness && (
            <div className={`mt-4 rounded-2xl px-4 py-3 text-sm ${readiness.state === "READY" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`} data-testid="project-readiness" role="status">
               <strong>{readiness.state === "READY" ? "Ownership ready" : "Ownership incomplete"}</strong>
               {readiness.blockers.length > 0 && <ul className="mt-1 list-disc pl-5">{readiness.blockers.map((blocker) => <li key={blocker.code}>{blocker.message}</li>)}</ul>}
            </div>
         )}

         <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
               <p className="text-sm font-medium text-slate-500">Development Manager</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]" data-testid="view-dm">{view.developmentManager?.fullName ?? "—"}</p>
            </Card>
            {!scope.selfOnly && (
               <Card>
                  <p className="text-sm font-medium text-slate-500">Team Leads</p>
                  <ul className="mt-1 text-sm font-semibold text-[#16213e]" data-testid="view-team-leads">
                     {view.teamLeads.map((lead) => <li key={lead.teamId}>{lead.fullName}</li>)}
                     {view.teamLeads.length === 0 && <li className="font-normal text-slate-400">None</li>}
                  </ul>
               </Card>
            )}
         </div>

         <h2 className="mt-6 text-lg font-semibold text-[#16213e]">{heading}</h2>
         <Card className="mt-3 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Resource</th>
                     <th className="px-5 py-3">Team Lead</th>
                     <th className="px-5 py-3">Role</th>
                     <th className="px-5 py-3 text-center">Allocation</th>
                     <th className="px-5 py-3">Start</th>
                     <th className="px-5 py-3">Planned release</th>
                     <th className="px-5 py-3">Status</th>
                     {!scope.selfOnly && <th className="px-5 py-3">Leave</th>}
                  </tr>
               </thead>
               <tbody>
                  {assignments.map((a) => (
                     <tr key={a.assignmentId} className="border-b border-slate-50 last:border-0" data-testid="view-assignment">
                        <td className="px-5 py-3">
                           <div className="flex items-center gap-2">
                              <Avatar name={a.fullName} size={24} />
                              <span className="font-medium text-[#16213e]">{a.fullName}</span>
                              {a.isShared && <Badge variant="warning">Shared</Badge>}
                              {a.isFuture && <Badge variant="neutral">Future</Badge>}
                              {a.status === "RELEASE_SCHEDULED" && <Badge variant="warning">Release scheduled</Badge>}
                           </div>
                        </td>
                        <td className="px-5 py-3 text-slate-600">{a.teamLeadName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{a.projectRole ?? "—"}</td>
                        <td className="px-5 py-3 text-center font-medium text-[#16213e]">{a.allocationPercentage}%</td>
                        <td className="px-5 py-3 text-slate-500">{a.startDate.toLocaleDateString()}</td>
                        <td className="px-5 py-3 text-slate-500">{a.plannedReleaseDate ? a.plannedReleaseDate.toLocaleDateString() : "—"}</td>
                        <td className="px-5 py-3"><Badge variant={a.status === "ACTIVE" ? "success" : "neutral"}>{STATUS_LABEL[a.status] ?? a.status}</Badge></td>
                        {!scope.selfOnly && <td className="px-5 py-3" data-testid={`project-leave-${a.userId}`}>{overlay.get(a.userId) ? <LeaveOverlayBadge overlay={overlay.get(a.userId)} /> : <span className="text-xs text-slate-400">—</span>}</td>}
                     </tr>
                  ))}
                  {assignments.length === 0 && (
                     <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">No one is assigned to this project yet.</td></tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
