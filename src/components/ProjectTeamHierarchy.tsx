import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import type { ProjectView } from "@/lib/projectAccess";
import { projectTeamHierarchy } from "@/lib/project/teamHierarchy";

export default function ProjectTeamHierarchy({ view }: { view: ProjectView }) {
   if (view.scope.selfOnly) return null;
   const groups = projectTeamHierarchy(view);
   return <section className="rounded-2xl border border-slate-200 bg-surface p-4 sm:p-5" data-testid="project-team-hierarchy">
      <div className="flex flex-wrap items-center justify-between gap-2">
         <Link href={`/resources/my-projects/${view.project.id}`} className="font-semibold text-primary no-underline hover:text-ink">{view.project.name}</Link>
         <span className="text-xs text-slate-500">{groups.length} {groups.length === 1 ? "team" : "teams"} · {groups.reduce((sum, group) => sum + group.members.length, 0)} resources</span>
      </div>
      <div className="mt-4 flex items-center gap-3 rounded-xl bg-primary-soft p-3">
         {view.developmentManager && <Avatar name={view.developmentManager.fullName} size={32} />}
         <div><p className="text-xs font-medium text-slate-500">Development Manager</p><p className="text-sm font-semibold text-ink">{view.developmentManager?.fullName ?? "Not assigned"}</p>{view.developmentManager && <p className="mt-1 text-xs text-slate-500">{view.developmentManager.roleName ?? "Role not set"}</p>}</div>
      </div>
      <ul className="ml-4 mt-1 space-y-3 border-l-2 border-slate-200 py-3 pl-4 sm:pl-6">
         {groups.map(group => <li key={group.leadId ?? "unassigned"} className="rounded-xl border border-slate-200" data-testid="hierarchy-team">
            <details open>
               <summary className="cursor-pointer rounded-xl p-3 text-sm marker:text-slate-400">
                  <span className="ml-1 inline-flex items-center gap-2 align-middle"><Avatar name={group.leadName} size={28} /><span><span className="block font-semibold text-ink">{group.leadName}</span><span className="text-xs text-slate-500">{group.leadId ? group.roleName : "Assignment needed"} · {group.members.length} {group.members.length === 1 ? "resource" : "resources"}</span></span></span>
               </summary>
               <ul className="mx-3 mb-3 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3">
                  {group.members.map(member => <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="hierarchy-member">
                     <div className="flex min-w-0 items-center gap-2"><Avatar name={member.name} size={24} /><div><p className="text-sm font-medium text-ink">{member.name}</p><p className="text-xs text-slate-500">{member.role}</p></div></div>
                     <div className="flex items-center gap-2">{member.upcoming && <Badge variant="neutral">Upcoming</Badge>}<span className="text-xs font-semibold tabular-nums text-slate-600">{member.share}%</span></div>
                  </li>)}
                  {group.members.length === 0 && <li className="py-3 text-xs text-slate-500">No resources assigned to this team yet.</li>}
               </ul>
            </details>
         </li>)}
         {groups.length === 0 && <li className="py-2 text-sm text-slate-500">No team leaders or resources assigned yet.</li>}
      </ul>
   </section>;
}
