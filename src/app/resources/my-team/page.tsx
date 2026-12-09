import { requireUser } from "@/lib/auth";
import { getMyReportingTeam } from "@/lib/reporting/myTeam";
import { getMyProjects, getProjectViewForActor } from "@/lib/projectAccess";
import ProjectTeamHierarchy from "@/components/ProjectTeamHierarchy";
import Avatar from "@/components/ui/Avatar";

export default async function MyTeamPage() {
   const actor = await requireUser();
   const [people, projects] = await Promise.all([getMyReportingTeam(actor.id), getMyProjects(actor)]);
   const managed = projects.filter(project => project.relations.some(role => role !== "RESOURCE"));
   const views = await Promise.all(managed.map(project => getProjectViewForActor(actor, project.projectId)));
   const children = (parentId: number): React.ReactNode => <ul className="ml-4 space-y-3 border-l-2 border-slate-200 py-3 pl-4 sm:pl-6">
      {people.filter(person => person.reportsToId === parentId).map(person => {
         const reports = people.filter(child => child.reportsToId === person.id);
         return <li key={person.id} className="rounded-xl border border-slate-200 bg-surface" data-testid="reporting-team-person">
            {reports.length ? <details open><summary className="cursor-pointer p-3 text-sm"><span className="ml-1 inline-flex items-center gap-2 align-middle"><Avatar name={person.fullName} size={28} /><span><span className="block font-semibold text-ink">{person.fullName}</span><span className="text-xs text-slate-500">{person.role?.name ?? person.jobTitle ?? "Role not set"} · {reports.length} direct reports</span></span></span></summary>{children(person.id)}</details>
               : <div className="flex items-center gap-2 p-3"><Avatar name={person.fullName} size={28} /><div><p className="text-sm font-medium text-ink">{person.fullName}</p><p className="text-xs text-slate-500">{person.role?.name ?? person.jobTitle ?? "Role not set"}</p></div></div>}
         </li>;
      })}
   </ul>;
   return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold text-ink">My team</h1>
      <p className="mt-2 text-sm text-slate-500">Your reporting hierarchy and the Heads and resources in the projects you lead or manage.</p>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-surface p-4 sm:p-5" aria-labelledby="reporting-team-heading">
         <h2 id="reporting-team-heading" className="text-lg font-semibold text-ink">Reporting hierarchy <span className="text-sm font-normal text-slate-500">({people.length} people)</span></h2>
         <p className="mt-1 text-xs text-slate-500">Everyone who reports to you, including each manager’s team at every level.</p>
         <div className="mt-4 flex items-center gap-3 rounded-xl bg-primary-soft p-3"><Avatar name={actor.fullName} size={32} /><div><p className="text-sm font-semibold text-ink">{actor.fullName} <span className="font-normal text-primary">(You)</span></p><p className="text-xs text-slate-500">{actor.role?.name ?? actor.jobTitle}</p></div></div>
         {people.length ? children(actor.id) : <p className="mt-4 text-sm text-slate-500">No reporting lines are assigned under you. Your project teams appear below.</p>}
      </section>
      <section className="mt-8" aria-labelledby="project-teams-heading"><h2 id="project-teams-heading" className="text-lg font-semibold text-ink">Project teams</h2><p className="mt-1 text-sm text-slate-500">Development Manager, Heads, and their assigned resources. Upcoming members are marked.</p><div className="mt-4 space-y-4">{views.filter(view => view && !view.scope.selfOnly).map(view => view && <ProjectTeamHierarchy key={view.project.id} view={view} />)}{managed.length === 0 && <p className="text-sm text-slate-500">You do not currently lead or manage a project.</p>}</div></section>
   </main>;
}
