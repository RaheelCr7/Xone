"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { daysBetween, parseCalendarDay } from "@/lib/leave/leaveRules";
import { personCapacity, projectAnalytics, simulateAssignment, type PmoData, type PmoPerson } from "@/lib/pmoPlanning";
import { contributionNumber as n } from "@/lib/timelineContribution";
import { addIsoDays, shortDay } from "@/lib/timelineView";
import { toCsv } from "@/lib/csv";
import Card from "@/components/ui/Card";

const field = "rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink";
const value = (number: number | null) => number === null ? "Unavailable" : n(number);
const tabs = [{ key: "portfolio", label: "Project portfolio" }, { key: "people", label: "Resource register" }, { key: "capacity", label: "Weekly capacity" }, { key: "leave", label: "Leave impact" }, { key: "planning", label: "What-if planning" }] as const;

export default function PmoWorkspace({ data }: { data: PmoData }) {
   const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("portfolio");
   const [query, setQuery] = useState("");
   const [department, setDepartment] = useState("");
   const [project, setProject] = useState("");
   const [state, setState] = useState("");
   const [projectStatus, setProjectStatus] = useState("");
   const [riskOnly, setRiskOnly] = useState(false);
   const [candidate, setCandidate] = useState("");
   const [allocation, setAllocation] = useState("25");
   const [scenarioFrom, setScenarioFrom] = useState(data.period.from);
   const [scenarioTo, setScenarioTo] = useState(data.period.to);
   const q = query.trim().toLowerCase();
   const people = useMemo(() => data.people.filter((person) => {
      const capacity = personCapacity(person);
      return (!department || person.department === department)
         && (!project || person.assignments.some((a) => String(a.projectId) === project))
         && (!q || [person.name, person.department, person.title, ...person.skills, ...person.assignments.map((a) => a.projectName)].join(" ").toLowerCase().includes(q))
         && (!state || (state === "shared" && person.shared) || (state === "bench" && person.requiresProject && person.currentPercent === 0) || (state === "over" && capacity.overloadedDays > 0) || (state === "leave" && (capacity.leaveDays ?? 0) > 0) || (state === "free" && (capacity.freeDays ?? 0) > 0));
   }), [data.people, department, project, q, state]);
   const projects = data.projects.filter((p) => (!department || people.some((person) => person.assignments.some((assignment) => assignment.projectId === p.id))) && (!project || String(p.id) === project) && (!projectStatus || p.status === projectStatus))
      .map((project) => ({ project, analytics: projectAnalytics(project, people, data.today) }))
      .filter(({ project, analytics }) => (!riskOnly || analytics.warnings.length > 0) && (!q || [project.name, project.code, project.manager].join(" ").toLowerCase().includes(q) || people.some((person) => person.assignments.some((a) => a.projectId === project.id))));
   const capacities = people.map(personCapacity);
   const known = capacities.every((entry) => entry.availableDays !== null);
   const total = (key: "freeDays" | "effectiveDays" | "leaveDays") => known ? capacities.reduce((sum, entry) => sum + (entry[key] ?? 0), 0) : null;
   const weeks = Array.from({ length: Math.ceil(data.period.span / 7) }, (_, i) => i * 7);
   const selected = people.find((person) => String(person.id) === candidate);
   let simulation: ReturnType<typeof simulateAssignment> = null;
   let scenarioError = "";
   try {
      const start = daysBetween(parseCalendarDay(data.period.from), parseCalendarDay(scenarioFrom));
      const end = daysBetween(parseCalendarDay(data.period.from), parseCalendarDay(scenarioTo)) + 1;
      if (start < 0 || end > data.period.span || start >= end) scenarioError = "Choose dates inside the reporting period.";
      else if (selected) {
         simulation = simulateAssignment(selected, Number(allocation), start, end);
         if (!simulation) scenarioError = "Enter an allocation between 1 and 100%.";
      }
   } catch { scenarioError = "Choose valid scenario dates."; }

   function download() {
      let headers: string[], rows: (string | number)[][];
      if (tab === "portfolio") {
         headers = ["Project", "Code", "Status", "People now", "Shared people now", "Planned days", "Effective days", "Days lost to leave", "Retained %", "Unmet demand", "Warnings"];
         rows = projects.map(({ project: p, analytics: a }) => [p.name, p.code, p.status, a.currentPeople, a.sharedPeople, n(a.plannedDays), value(a.effectiveDays), value(a.lostDays), value(a.retainedPercent), value(p.unmetDemand), a.warnings.join("; ")]);
      } else if (tab === "capacity") {
         headers = ["Person", "Department", "Week from", "Working days", "Leave days", "Available days", "Planned days", "Effective days", "Free days", "Peak allocation %"];
         rows = people.flatMap((person) => weeks.map((start) => { const c = personCapacity({ days: person.days.filter((d) => d.offset >= start && d.offset < start + 7) }); return [person.name, person.department, addIsoDays(data.period.from, start), c.workingDays, value(c.leaveDays), value(c.availableDays), n(c.plannedDays), value(c.effectiveDays), value(c.freeDays), c.peakPercent]; }));
      } else {
         headers = ["Person", "Department", "Projects", "Allocation now %", "Shared now", "Working days", "Leave days", "Available days", "Effective days", "Free days", "Overloaded working days", "Leave dates"];
         rows = people.map((person) => { const c = personCapacity(person); return [person.name, person.department, [...new Set(person.assignments.map((a) => a.projectName))].join("; "), person.currentPercent, person.shared ? "Yes" : "No", c.workingDays, value(c.leaveDays), value(c.availableDays), value(c.effectiveDays), value(c.freeDays), c.overloadedDays, person.timeOff.map((leave) => leave.label).join("; ")]; });
      }
      const url = URL.createObjectURL(new Blob(["\uFEFF", toCsv(headers, rows)], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a"); link.href = url; link.download = `pmo-${tab}-${data.period.from}-${data.period.to}.csv`; link.click(); URL.revokeObjectURL(url);
   }

   function personName(person: PmoPerson) {
      return <div><Link href={`/resources/${person.id}`} className="font-semibold text-ink hover:text-primary">{person.name}</Link><p className="text-xs text-slate-500">{person.department} · {person.title}</p></div>;
   }

   return <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
         {[["People", people.length], ["Projects", projects.length], ["Shared now", people.filter((p) => p.shared).length], ["Free working days", value(total("freeDays"))], ["Contribution days", value(total("effectiveDays"))], ["Leave working days", value(total("leaveDays"))]].map(([label, count]) => <Card key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-ink">{count}</p></Card>)}
      </div>
      <Card>
         <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Search resources or projects" placeholder="Search people, skills, projects…" value={query} onChange={(e) => setQuery(e.target.value)} className={`${field} min-w-56 flex-1`} />
            <select aria-label="Department" className={field} value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">All departments</option>{[...new Set(data.people.map((person) => person.department))].sort().map((name) => <option key={name} value={name}>{name}</option>)}</select>
            <select aria-label="Project" className={field} value={project} onChange={(e) => setProject(e.target.value)}><option value="">All projects</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <select aria-label="Resource filter" className={field} value={state} onChange={(e) => setState(e.target.value)}><option value="">All resources</option><option value="shared">Shared now</option><option value="bench">Bench now</option><option value="over">Overallocated in period</option><option value="leave">Leave in period</option><option value="free">Available capacity</option></select>
            <button onClick={() => { setQuery(""); setDepartment(""); setProject(""); setState(""); setProjectStatus(""); setRiskOnly(false); }} className="px-3 py-2 text-sm text-primary">Clear filters</button>
            <button onClick={download} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white">Export filtered CSV</button>
         </div>
         <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="PMO views">{tabs.map((item) => <button key={item.key} role="tab" aria-selected={tab === item.key} onClick={() => setTab(item.key)} className={`rounded-full px-4 py-2 text-sm font-medium ${tab === item.key ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}>{item.label}</button>)}</div>
      </Card>
      <p className="text-xs leading-5 text-slate-500">{data.scopeLabel}. Reporting period: {data.period.from} to {data.period.to}. Day figures are planned working-day equivalents after approved leave, excluding weekends and holidays. Current allocation and shared status refer to today. Total workload includes all assignments, even when the project filter is selected. Unavailable means leave visibility is restricted.</p>

      {tab === "portfolio" && <Card>
         <div className="mb-4 flex flex-wrap items-center gap-3"><h2 className="flex-1 text-lg font-semibold text-ink">Project portfolio</h2><select aria-label="Project status" value={projectStatus} onChange={(e) => setProjectStatus(e.target.value)} className={field}><option value="">All project statuses</option>{["ACTIVE", "PLANNED", "ON_HOLD", "COMPLETED", "CANCELLED"].map((s) => <option key={s}>{s}</option>)}</select><label className="text-sm text-slate-600"><input type="checkbox" checked={riskOnly} onChange={(e) => setRiskOnly(e.target.checked)} className="mr-2" />Needs attention</label></div>
         <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="border-b border-slate-200 text-xs text-slate-500"><tr>{["Project / leadership", "People now", "Shared now", "Planned days", "Effective days", "Leave loss", "Retained", "Demand", "Attention"].map((label) => <th key={label} className="px-2 py-3 font-medium">{label}</th>)}</tr></thead><tbody>{projects.map(({ project: p, analytics: a }) => <tr key={p.id} className="border-b border-slate-100 align-top"><td className="px-2 py-3"><Link href={`/resources/pmo/projects/${p.id}`} className="font-semibold text-primary">{p.name}</Link><p className="text-xs text-slate-500">{p.status}</p><p className="mt-1 text-xs text-slate-500">{p.manager ?? "No Development Manager"} · {p.leads} leads</p></td><td className="px-2 py-3">{a.currentPeople}<span className="block text-xs text-slate-500">{a.periodPeople} in period</span></td><td className="px-2 py-3">{a.sharedPeople}</td><td className="px-2 py-3">{n(a.plannedDays)}</td><td className="px-2 py-3 font-semibold text-emerald-700">{value(a.effectiveDays)}</td><td className="px-2 py-3 text-rose-700">{value(a.lostDays)}</td><td className="px-2 py-3">{a.retainedPercent === null ? "—" : `${n(a.retainedPercent)}%`}</td><td className="px-2 py-3">{value(p.unmetDemand)}</td><td className="max-w-48 px-2 py-3 text-xs text-amber-700">{a.warnings.join(" · ") || "No flagged risks"}</td></tr>)}</tbody></table></div>
         {!projects.length && <p className="py-6 text-center text-sm text-slate-500">No projects match these filters.</p>}
      </Card>}

      {tab === "people" && <Card><h2 className="mb-4 text-lg font-semibold text-ink">Resource register</h2><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="border-b border-slate-200 text-xs text-slate-500"><tr>{["Person", "Project allocations", "Current total", "Leave days", "Available days", "Contribution days", "Free days", "Capacity warning"].map((label) => <th key={label} className="px-2 py-3 font-medium">{label}</th>)}</tr></thead><tbody>{people.map((person) => { const c = personCapacity(person); return <tr key={person.id} className="border-b border-slate-100 align-top"><td className="px-2 py-3">{personName(person)}<p className="mt-1 max-w-44 text-xs text-slate-500">{person.skills.join(", ")}</p></td><td className="px-2 py-3">{person.assignments.map((a) => <p key={a.id} className="mb-1 text-xs"><Link href={`/resources/pmo/projects/${a.projectId}`} className="text-primary">{a.projectName}</Link> · {a.percent}%<span className="block text-slate-500">{a.start} → {a.end ?? "Open ended"}{a.lead ? ` · ${a.lead}` : ""}</span></p>)}{!person.assignments.length && <span className="text-slate-500">{person.requiresProject ? "No assignment in period" : "No project required"}</span>}</td><td className="px-2 py-3">{person.currentPercent}%{person.shared && <p className="text-xs text-violet-700">Shared</p>}</td><td className="px-2 py-3 text-rose-700">{value(c.leaveDays)}</td><td className="px-2 py-3">{value(c.availableDays)}</td><td className="px-2 py-3 font-semibold text-emerald-700">{value(c.effectiveDays)}</td><td className="px-2 py-3">{value(c.freeDays)}</td><td className="px-2 py-3 text-xs text-amber-700">{c.overloadedDays ? `${c.overloadedDays} overloaded working days · peak ${c.peakPercent}%` : "Within capacity"}</td></tr>; })}</tbody></table></div>{!people.length && <p className="py-6 text-center text-sm text-slate-500">No resources match these filters.</p>}</Card>}

      {tab === "capacity" && <Card><h2 className="text-lg font-semibold text-ink">Weekly capacity heatmap</h2><p className="mt-1 text-xs text-slate-500">Percentages show peak scheduled workload in each week. Days off are shown separately so a short conflict cannot disappear into an average.</p><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th className="min-w-48 px-2 py-3">Person</th>{weeks.map((week) => <th key={week} className="min-w-28 px-2 py-3">{shortDay(addIsoDays(data.period.from, week))}</th>)}</tr></thead><tbody>{people.map((person) => <tr key={person.id} className="border-t border-slate-100"><td className="px-2 py-3">{personName(person)}</td>{weeks.map((start) => { const c = personCapacity({ days: person.days.filter((d) => d.offset >= start && d.offset < start + 7) }); return <td key={start} className="p-1"><div className={`rounded-xl p-3 ${c.peakPercent > 100 ? "bg-rose-50 text-rose-700" : c.leaveDays && c.leaveDays === c.workingDays ? "bg-slate-100 text-slate-600" : c.peakPercent === 100 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}><strong>{c.peakPercent}% peak</strong><p>{value(c.freeDays)} days free</p><p>{value(c.leaveDays)} days off</p></div></td>; })}</tr>)}</tbody></table></div></Card>}

      {tab === "leave" && <Card><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-ink">Leave and delivery impact</h2><div className="flex gap-4 text-sm"><Link href="/leave" className="font-medium text-primary">Add my leave</Link><Link href="/leave/team" className="font-medium text-primary">Team calendar</Link><Link href="/leave/approvals" className="font-medium text-primary">Leave approvals</Link></div></div><div className="mt-4 space-y-4">{people.filter((p) => p.timeOff.length > 0).map((person) => <div key={person.id} className="rounded-xl border border-slate-200 p-4">{personName(person)}<p className="mt-2 text-sm text-rose-700">{person.timeOff.map((leave) => leave.label).join(" · ")}</p><div className="mt-2 space-y-1">{person.assignments.filter((a) => a.contribution && a.contribution.leaveDays > 0).map((a) => <p key={a.id} className="text-sm text-slate-600">{a.projectName}: {n(a.plannedDays)} planned → <strong className="text-emerald-700">{n(a.contribution!.contributionDays)} effective days</strong> at {a.percent}% allocation</p>)}</div></div>)}{!people.some((p) => p.timeOff.length) && <p className="py-6 text-sm text-slate-500">No visible approved leave in this period.</p>}</div></Card>}

      {tab === "planning" && <Card><h2 className="text-lg font-semibold text-ink">What-if assignment planner</h2><p className="mt-1 text-sm text-slate-500">Preview an additional allocation against daily workload and approved leave. This scenario does not change assignments.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs text-slate-500">Person<select value={candidate} onChange={(e) => setCandidate(e.target.value)} className={`${field} mt-1 w-full`}><option value="">Choose a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="text-xs text-slate-500">Additional allocation %<input type="number" min="1" max="100" value={allocation} onChange={(e) => setAllocation(e.target.value)} className={`${field} mt-1 w-full`} /></label><label className="text-xs text-slate-500">From<input type="date" value={scenarioFrom} onChange={(e) => setScenarioFrom(e.target.value)} className={`${field} mt-1 w-full`} /></label><label className="text-xs text-slate-500">Through<input type="date" value={scenarioTo} onChange={(e) => setScenarioTo(e.target.value)} className={`${field} mt-1 w-full`} /></label></div>{scenarioError && <p role="alert" className="mt-3 text-sm text-rose-700">{scenarioError}</p>}{simulation && <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700"><p>{simulation.workingDays} working days · {value(simulation.leaveDays)} leave days · <strong>{value(simulation.contributionDays)} additional contribution days</strong></p><p>Peak workload after adding this assignment: <strong>{simulation.peakPercent}%</strong></p><p className={simulation.conflictDays ? "text-rose-700" : "text-emerald-700"}>{simulation.conflictDays} working days would exceed 100% allocation.</p><p>{value(simulation.leaveConflictDays)} working days overlap approved leave.</p></div>}<Link href="/resources" className="mt-4 inline-block text-sm font-semibold text-primary">Open allocation board to make an assignment →</Link></Card>}
   </div>;
}
