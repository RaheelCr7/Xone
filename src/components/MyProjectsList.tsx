"use client";

import { useState } from "react";
import Link from "next/link";
import type { MyProjectSummary } from "@/lib/projectAccess";
import { PROJECT_RELATION_LABEL } from "@/lib/projectMembershipCore";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import NavIcon from "@/components/NavIcon";

const statusLabel: Record<string, string> = { ACTIVE: "Active", PLANNED: "Upcoming", RELEASE_SCHEDULED: "Release scheduled", ON_HOLD: "On hold", COMPLETED: "Completed", CANCELLED: "Cancelled" };
const dateLabel = (date: Date | null | undefined) => date ? new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" }) : "Not set";
const relationLabel = (relation: keyof typeof PROJECT_RELATION_LABEL) => PROJECT_RELATION_LABEL[relation];
const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold no-underline transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export default function MyProjectsList({ projects, today }: { projects: MyProjectSummary[]; today: string }) {
   const [query, setQuery] = useState("");
   const [filter, setFilter] = useState("all");
   const now = new Date(today);
   const upcoming = (project: MyProjectSummary) => project.myAssignments.length > 0 && project.myAssignments.every(assignment => new Date(assignment.startDate) > now);
   const counts = { all: projects.length, current: projects.filter(project => !upcoming(project)).length, upcoming: projects.filter(upcoming).length };
   const visible = projects.filter(project => {
      const text = [project.name, project.projectCode, project.developmentManagerName, ...project.teamLeadNames, project.employeeRole, ...project.relations.map(relationLabel)].join(" ").toLowerCase();
      return text.includes(query.trim().toLowerCase()) && (filter === "all" || (filter === "upcoming" ? upcoming(project) : !upcoming(project)));
   });
   return <>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
         <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">My workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">My projects</h1><p className="mt-2 text-sm text-slate-600">Your projects, teams and assignment dates in one place.</p></div>
         {projects.some(project => project.relations.some(role => role !== "RESOURCE")) && <Link href="/resources/my-team" className={`${action} border border-slate-200 bg-surface text-slate-700 hover:bg-primary-soft`}><NavIcon id="team" className="h-4 w-4" />My team hierarchy</Link>}
      </header>
      <div className="mt-5 grid grid-cols-3 gap-3" aria-label="Project summary">
         {([ ["All projects", counts.all], ["Current", counts.current], ["Upcoming", counts.upcoming] ] as const).map(([label, count]) => <div key={label} className="rounded-xl border border-slate-200 bg-surface p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{count}</p></div>)}
      </div>
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
         <label className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 sm:max-w-sm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.75" /><path d="m16 16 4.5 4.5" /></svg><span className="sr-only">Search my projects</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search project, manager or person" className="w-full bg-transparent py-2 text-sm text-ink outline-none" /></label>
         <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" aria-label="Filter projects">{(["all", "current", "upcoming"] as const).map(key => <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key} className={`min-h-9 rounded-lg px-3 py-2 text-xs font-semibold capitalize transition focus-visible:outline-2 focus-visible:outline-primary ${filter === key ? "bg-surface text-primary shadow-sm" : "text-slate-600 hover:text-ink"}`}>{key} <span className="ml-1 tabular-nums opacity-70">{counts[key]}</span></button>)}</div>
      </div>
      <p role="status" className="mb-3 text-xs text-slate-500">Showing {visible.length} of {projects.length} projects</p>
      <div className="space-y-5">
         {visible.map(project => {
            const future = upcoming(project);
            const current = project.myAssignments.filter(assignment => new Date(assignment.startDate) <= now);
            const booked = current.length ? current : project.myAssignments.filter(assignment => new Date(assignment.startDate).getTime() === Math.min(...project.myAssignments.map(row => new Date(row.startDate).getTime())));
            const allocation = booked.length ? Math.round(booked.reduce((sum, assignment) => sum + assignment.allocationPercentage, 0) * 100) / 100 : null;
            const href = `/resources/my-projects/${project.projectId}`;
            return <article key={project.projectId} className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-sm" data-testid="my-project-card">
               <div className="flex flex-wrap items-start justify-between gap-5 p-5">
                  <div className="flex min-w-0 flex-1 items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><NavIcon id="building" /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Link href={href} className="break-words text-xl font-semibold text-ink no-underline hover:text-primary">{project.name}</Link><Badge variant={project.status === "ACTIVE" ? "success" : "neutral"}>{statusLabel[project.status] ?? project.status}</Badge></div><p className="mt-1 font-mono text-xs text-slate-500">{project.projectCode}</p><div className="mt-2"><Badge variant="neutral">{project.employeeRole ?? "Role not set"}</Badge></div></div></div>
                  <div className="min-w-36 rounded-xl bg-primary-soft px-4 py-3"><p className="text-xs font-medium text-slate-600">{future ? "Upcoming allocation" : "My allocation"}</p><p className="mt-1 text-2xl font-semibold tabular-nums text-primary">{allocation === null ? "Leadership" : `${allocation}%`}</p>{allocation !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-primary/10" role="img" aria-label={`${allocation}% allocation`}><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, allocation))}%` }} /></div>}</div>
               </div>
               <dl className="grid gap-4 border-y border-slate-100 bg-slate-50/70 px-5 py-4 sm:grid-cols-3">
                  <div><dt className="text-xs font-medium text-slate-500">Development Manager</dt><dd className="mt-1.5 flex items-center gap-2 text-sm font-medium text-ink" data-testid="my-project-dm">{project.developmentManagerName && <Avatar name={project.developmentManagerName} size={24} />}{project.developmentManagerName ?? "Not assigned"}</dd>{project.developmentManagerName && <dd className="mt-1 text-xs text-slate-500">{project.developmentManagerRole ?? "Role not set"}</dd>}</div>
                  <div><dt className="text-xs font-medium text-slate-500">{project.teamLeadRoles?.length && new Set(project.teamLeadRoles.map(person => person.roleName)).size === 1 ? project.teamLeadRoles[0].roleName : "Team leadership"}</dt><dd className="mt-1.5 text-sm font-medium text-ink" data-testid="my-project-team-leads">{project.teamLeadNames.length ? project.teamLeadNames.map(name => <span key={name} className="mb-1 block">{name}<span className="mt-1 block text-xs font-normal text-slate-500">{project.teamLeadRoles?.find(person => person.fullName === name)?.roleName ?? "Role not set"}</span></span>) : "Not assigned"}</dd></div>
                  <div><dt className="text-xs font-medium text-slate-500">Project team</dt><dd className="mt-1.5 flex items-center gap-2 text-sm font-medium text-ink"><NavIcon id="team" className="h-4 w-4 text-slate-400" />{project.peopleCount} people <span className="text-xs font-normal text-slate-500">including leadership</span></dd></div>
               </dl>
               {project.myAssignments.map(assignment => <div key={assignment.assignmentId} className="grid gap-3 border-b border-slate-100 px-5 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4" data-testid="my-project-assignment">
                  <div><p className="text-xs text-slate-500">Employee role</p><p className="mt-1 font-medium text-ink">{project.employeeRole ?? "Role not set"}</p><p className="mt-1 text-xs text-slate-500" data-testid="my-project-tl">{project.teamLeadRoles?.find(person => person.fullName === assignment.teamLeadName)?.roleName ?? "Team contact"}: {assignment.teamLeadName ?? (project.teamLeadNames.join(", ") || "Not assigned")}</p></div>
                  <div><p className="flex items-center gap-1 text-xs text-slate-500"><NavIcon id="calendar" className="h-3.5 w-3.5" />Start date</p><p className="mt-1 font-medium text-ink">{dateLabel(assignment.startDate)}</p></div>
                  <div><p className="text-xs text-slate-500">Planned release</p><p className="mt-1 font-medium text-ink">{dateLabel(assignment.releaseDate ?? assignment.plannedReleaseDate)}</p></div>
                  <div><p className="mb-1 text-xs text-slate-500">Assignment status</p><Badge variant={assignment.status === "ACTIVE" ? "success" : "neutral"}>{statusLabel[assignment.status] ?? assignment.status}</Badge>{project.myAssignments.length > 1 && <span className="ml-2 text-xs font-medium">{assignment.allocationPercentage}%</span>}</div>
               </div>)}
               <footer className="flex flex-wrap items-center justify-end gap-2 px-5 py-3">
                  {project.relations.some(role => role !== "RESOURCE") && <Link href={`${href}#project-time-off`} className={`${action} border border-slate-200 text-slate-700 hover:bg-primary-soft`}><NavIcon id="calendar" className="h-4 w-4" />Time off</Link>}
                  <Link href={`${href}#project-team`} className={`${action} border border-slate-200 text-slate-700 hover:bg-primary-soft`}><NavIcon id="team" className="h-4 w-4" />View project team</Link>
                  <Link href={href} className={`${action} brand-action bg-primary text-white hover:opacity-90`}><NavIcon id="reports" className="h-4 w-4" />Open project<span className="sr-only"> {project.name}</span></Link>
               </footer>
            </article>;
         })}
         {visible.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-surface p-10 text-center"><NavIcon id="building" className="mx-auto h-8 w-8 text-slate-400" /><h2 className="mt-3 font-semibold text-ink">{projects.length ? "No matching projects" : "No project assignments yet"}</h2><p className="mt-2 text-sm text-slate-500">{projects.length ? "Try another search or show all projects." : "Your current and upcoming projects will appear here when you are assigned."}</p>{projects.length > 0 && <button onClick={() => { setQuery(""); setFilter("all"); }} className={`${action} mt-4 bg-primary-soft text-primary`}>Clear filters</button>}</div>}
      </div>
   </>;
}
