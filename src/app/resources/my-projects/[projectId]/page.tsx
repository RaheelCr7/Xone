import { releaseDateForDisplay } from "@/lib/resource/releaseDates";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getProjectViewForActor } from "@/lib/projectAccess";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import { getProjectReadiness } from "@/lib/project/readiness";
import NoAccess from "@/components/NoAccess";
import ProjectTeamHierarchy from "@/components/ProjectTeamHierarchy";
import ProjectTimeOff from "@/components/ProjectTimeOff";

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

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <Link href="/resources/my-projects" className="text-sm font-medium text-sky-600 hover:text-sky-800">&larr; My projects</Link>
         <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-ink">{project.name}</h1>
               <p className="mt-1 text-sm text-slate-500"><span className="font-mono">{project.projectCode}</span>{project.clientName && <span> &middot; {project.clientName}</span>}</p>
               <p className="mt-1 text-sm text-slate-600" data-testid="project-people-count">{view.peopleCount} people on project, including leadership</p>
            </div>
            <Badge variant={project.status === "ACTIVE" ? "success" : "neutral"}>{project.status}</Badge>
         </div>

         {readiness && (
            <div className={`mt-4 rounded-2xl px-4 py-3 text-sm ${readiness.state === "READY" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`} data-testid="project-readiness" role="status">
               <strong>{readiness.state === "READY" ? "Ownership ready" : "Ownership incomplete"}</strong>
               {readiness.blockers.length > 0 && <ul className="mt-1 list-disc pl-5">{readiness.blockers.map((blocker) => <li key={blocker.code}>{blocker.message}</li>)}</ul>}
            </div>
         )}

         <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
               <p className="text-sm font-medium text-slate-500">Development Manager</p>
               <p className="mt-1 text-sm font-semibold text-ink" data-testid="view-dm">{view.developmentManager?.fullName ?? "—"}</p><p className="mt-1 text-xs text-slate-500">{view.developmentManager?.roleName}</p>
            </Card>
            {!scope.selfOnly && (
               <Card>
                  <p className="text-sm font-medium text-slate-500">{view.teamLeads.length && new Set(view.teamLeads.map(lead => lead.roleName)).size === 1 ? view.teamLeads[0].roleName : "Team leadership"}</p>
                  <ul className="mt-1 text-sm font-semibold text-ink" data-testid="view-team-leads">
                     {view.teamLeads.map((lead) => <li key={lead.teamId} className="mb-2">{lead.fullName}<span className="block text-xs font-normal text-slate-500">{lead.roleName}</span></li>)}
                     {view.teamLeads.length === 0 && <li className="font-normal text-slate-400">None</li>}
                  </ul>
               </Card>
            )}
            <Card>
               <p className="text-sm font-medium text-slate-500">Delivery Manager</p>
               <p className="mt-1 text-sm font-semibold text-ink" data-testid="view-delivery-manager">{view.deliveryManager?.fullName ?? "Not assigned"}</p><p className="mt-1 text-xs text-slate-500">{view.deliveryManager?.roleName}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Project Manager</p>
               <p className="mt-1 text-sm font-semibold text-ink" data-testid="view-project-manager">{view.projectManager?.fullName ?? "Not assigned"}</p><p className="mt-1 text-xs text-slate-500">{view.projectManager?.roleName}</p>
            </Card>
         </div>

         {!scope.selfOnly && <div id="project-team-hierarchy" className="mt-6 scroll-mt-24"><h2 className="mb-3 text-lg font-semibold text-ink">Project team hierarchy</h2><ProjectTeamHierarchy view={view} /></div>}
         {!scope.selfOnly && <ProjectTimeOff actor={user} view={view} />}

         {(
            <section id="project-team" className="mt-6 scroll-mt-24" aria-label="Project team">
               <h2 className="text-lg font-semibold text-ink">Project team ({view.peopleCount})</h2>
               <p className="mt-1 text-sm text-slate-500">Everyone currently on this project, including leadership. Each person appears once.</p>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm" data-testid="project-people-roster">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr><th className="px-5 py-3">Person</th><th className="px-5 py-3">Team role</th>{!scope.selfOnly && <th className="px-5 py-3">Allocated on project</th>}</tr>
                     </thead>
                     <tbody>
                        {view.people.map(person => (
                           <tr key={person.userId} className="border-b border-slate-50 last:border-0" data-testid="project-person">
                              <td className="px-5 py-3"><div className="flex items-center gap-2"><Avatar name={person.fullName} size={28} /><span className="font-medium text-ink">{person.fullName}</span></div></td>
                              <td className="px-5 py-3 font-medium text-ink">{person.roles.length ? [...new Set(person.roles.map(role => role === "Resource" ? person.roleName ?? "Role not set" : role))].join(" · ") : person.roleName ?? "Role not set"}</td>
                              {!scope.selfOnly && <td className="px-5 py-3 text-slate-600">{person.allocationPercentage === null ? "Leadership · no allocation recorded" : `${person.allocationPercentage}%`}</td>}
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </Card>
            </section>
         )}

         {scope.selfOnly && (
            <>
               <h2 className="mt-6 text-lg font-semibold text-ink">My assignment</h2>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr>
                           <th className="px-5 py-3">Resource</th>
                           <th className="px-5 py-3">Team contact</th>
                           <th className="px-5 py-3">Role</th>
                           <th className="px-5 py-3 text-center">Allocation</th>
                           <th className="px-5 py-3">Start</th>
                           <th className="px-5 py-3">Planned release</th>
                           <th className="px-5 py-3">Status</th>
                        </tr>
                     </thead>
                     <tbody>
                        {assignments.map((a) => (
                           <tr key={a.assignmentId} className="border-b border-slate-50 last:border-0" data-testid="view-assignment">
                              <td className="px-5 py-3">
                                 <div className="flex items-center gap-2">
                                    <Avatar name={a.fullName} size={24} />
                                    <span className="font-medium text-ink">{a.fullName}</span>
                                    {a.isShared && <Badge variant="warning">Shared</Badge>}
                                    {a.isFuture && <Badge variant="neutral">Future</Badge>}
                                    {a.status === "RELEASE_SCHEDULED" && <Badge variant="warning">Release scheduled</Badge>}
                                 </div>
                              </td>
                              <td className="px-5 py-3 text-slate-600">{a.teamLeadName ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{a.roleName ?? "Role not set"}</td>
                              <td className="px-5 py-3 text-center font-medium text-ink">{a.allocationPercentage}%</td>
                              <td className="px-5 py-3 text-slate-500">{a.startDate.toLocaleDateString()}</td>
                              <td className="px-5 py-3 text-slate-500">{releaseDateForDisplay(a.plannedReleaseDate, project.expectedEndDate)?.toLocaleDateString() ?? "—"}</td>
                              <td className="px-5 py-3"><Badge variant={a.status === "ACTIVE" ? "success" : "neutral"}>{STATUS_LABEL[a.status] ?? a.status}</Badge></td>
                           </tr>
                        ))}
                        {assignments.length === 0 && (
                           <tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-400">No one is assigned to this project yet.</td></tr>
                        )}
                     </tbody>
                  </table>
               </Card>
            </>
         )}
      </div>
   );
}
