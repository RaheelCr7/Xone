"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
   MAX_TIMELINE_PEOPLE,
   assignLanes,
   barGeometry,
   bookedClass,
   groupByProject,
   itemLabel,
   legendProjects,
   peopleText,
   personMatches,
   timeOffSegments,
   projectTimeOffRows,
   type TimelineData,
   type TimelineItem,
   type TimelinePerson,
} from "@/lib/timelineView";
import { projectColor } from "@/lib/project/colors";
import { contributionNumber as number } from "@/lib/timelineContribution";

export interface TimelineNav {
   rangeText: string;
   prevHref: string;
   nextHref: string;
   todayHref: string;
   onDefaultWindow: boolean;
   ranges: { weeks: number; href: string; active: boolean }[];
}

const LANE_H = 38;
const PAD = 12;
const LEAVE_H = 8;
const RANGE_LABEL: Record<number, string> = { 4: "1 month", 12: "3 months", 26: "6 months" };

const chip = (active: boolean) =>
   `rounded-full px-3 py-1 text-xs font-medium transition ${active ? "bg-primary text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;
const HATCH = "repeating-linear-gradient(135deg, rgba(225,29,72,.55) 0 3px, rgba(225,29,72,.18) 3px 6px)";

function BookedText({ booked }: { booked: number }) {
   const state = bookedClass(booked);
   return <span className={state === "over" ? "font-medium text-rose-600" : "text-slate-500"}>{booked}% booked{state === "over" ? " · over" : ""}</span>;
}

function ContributionBreakdown({ item, detailed = false }: { item: TimelineItem; detailed?: boolean }) {
   const value = item.contribution;
   if (!value) return <p className="text-xs text-slate-500">Contribution unavailable: leave availability is outside your access.</p>;
   if (!detailed) return (
      <div className="grid gap-3 rounded-lg border border-slate-200 bg-surface p-3 text-sm sm:grid-cols-4">
         <div><p className="text-xs text-slate-500">Project</p><p className="mt-1 font-semibold text-ink">{item.projectName}</p></div>
         <div><p className="text-xs text-slate-500">Working days</p><p className="mt-1 font-medium text-ink">{number(value.workingDays)}</p></div>
         <div><p className="text-xs text-slate-500">Approved time off</p><p className={`mt-1 font-medium ${value.leaveDays > 0 ? "text-rose-700" : "text-slate-600"}`}>{number(value.leaveDays)} days</p></div>
         <div><p className="text-xs text-slate-500">Contribution</p><p className="mt-1 font-semibold text-ink">{number(value.contributionDays)} days · {item.percent}% share</p></div>
      </div>
   );
   const rows = [
      ["Assignment working days", `${number(value.workingDays)} days`, value.workingDays ? "100%" : "0%"],
      ["Planned contribution before leave", `${number(value.plannedDays)} days`, `${item.percent}% allocation`],
      ["Approved time off", `${number(value.leaveDays)} days`, `${number(value.leavePercent)}%`],
      ["Available after leave", `${number(value.availableDays)} days`, `${number(value.availablePercent)}%`],
      ["Effective contribution", `${number(value.contributionDays)} days`, `${number(value.contributionPercent)}%`],
   ];
   return (
      <div className="mt-3" data-testid="contribution-breakdown">
         <p className="text-xs font-semibold text-ink">Contribution in the selected period</p>
         <table className="mt-2 w-full text-left text-xs">
            <thead><tr className="text-slate-500"><th className="py-1 font-medium">Measure</th><th className="py-1 font-medium">Days</th><th className="py-1 font-medium">Share</th></tr></thead>
            <tbody>{rows.map(([label, days, percent]) => <tr key={label} className={label === "Effective contribution" ? "border-t border-slate-200 font-semibold text-emerald-700" : "text-slate-600"}><td className="py-1.5 pr-2">{label}</td><td className="py-1.5 pr-2 tabular-nums">{days}</td><td className="py-1.5 tabular-nums">{percent}</td></tr>)}</tbody>
         </table>
         <p className="mt-2 text-xs text-slate-500">Effective contribution = available working days × allocation. Percentages use assignment working days in this view. Weekends and company holidays are excluded.</p>
      </div>
   );
}

export default function AssignmentTimeline({ data, nav, totalPeople }: { data: TimelineData; nav: TimelineNav; totalPeople: number }) {
   const [query, setQuery] = useState("");
   const [focus, setFocus] = useState<number | null>(null);
   const [view, setView] = useState<"person" | "project" | "timeoff">("person");
   const [selected, setSelected] = useState<{ userId: number; itemId: number } | null>(null);

   useEffect(() => {
      if (!selected) return;
      const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setSelected(null); };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
   }, [selected]);

   const legend = useMemo(() => legendProjects(data.people), [data.people]);
   const visible = useMemo(
      () => data.people.filter((person) => personMatches(person, query) && (focus === null || person.items.some((item) => item.projectId === focus))),
      [data.people, query, focus],
   );
   const freeCount = visible.filter((person) => person.freeFromOff !== null).length;
   const groups = useMemo(() => groupByProject(visible).filter((group) => focus === null || group.projectId === focus), [visible, focus]);
   const timeOffRows = useMemo(() => projectTimeOffRows({ ...data, people: visible }).filter(row => focus === null || row.projectId === focus), [data, visible, focus]);
   const awayPeople = new Set(timeOffRows.map(row => row.userId)).size;

   const picked = selected ? data.people.find((p) => p.userId === selected.userId) : undefined;
   const pickedItem = picked?.items.find((i) => i.id === selected?.itemId);

   const { span, ticks, todayOff } = data;
   const cleared = query !== "" || focus !== null;

   function renderTrack(person: TimelinePerson, items: TimelineItem[], showFree: boolean, height: number, lanes: Map<number, number>) {
      return (
         <div className="relative flex-1" style={{ height }}>
            {ticks.map((tick) => <span key={tick.off} className="absolute top-0 bottom-0 w-px bg-slate-100" style={{ left: `${(tick.off / span) * 100}%` }} />)}
            {todayOff !== null && <span className="absolute top-0 bottom-0 z-[1] w-px bg-primary" style={{ left: `${(todayOff / span) * 100}%` }} />}
            {showFree && person.freeFromOff !== null && (() => {
               const geo = barGeometry(person.freeFromOff, null, span);
               return geo && (
                  <div
                     className="absolute flex items-center overflow-hidden whitespace-nowrap rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 text-xs font-medium text-emerald-600"
                     style={{ left: `${geo.left}%`, width: `${geo.width}%`, top: PAD, height: LANE_H - 4 }}
                     data-testid={`timeline-free-${person.userId}`}
                  >
                     Free from {person.freeFromLabel}
                  </div>
               );
            })()}
            {items.map((item) => {
               const geo = barGeometry(item.startOff, item.endOff, span);
               if (!geo) return null;
               const color = projectColor(item.projectId);
               const dim = focus !== null && item.projectId !== focus;
               const isSelected = selected?.itemId === item.id && selected.userId === person.userId;
               const timeOff = timeOffSegments(item, person.leave, span);
               const visibleStart = Math.max(0, item.startOff);
               const visibleSpan = Math.min(span, item.endOff ?? span) - visibleStart;
               return (
                  <button
                     key={item.id}
                     type="button"
                     onClick={() => setSelected(isSelected ? null : { userId: person.userId, itemId: item.id })}
                     aria-label={`${person.name} on ${item.projectName}, ${item.percent}%${timeOff.length ? `; time off ${timeOff.map((leave) => leave.label).join("; ")}` : ""}`}
                     aria-pressed={isSelected}
                     title={`${itemLabel(item, span)}${timeOff.length ? ` · Time off: ${timeOff.map((leave) => leave.label).join("; ")}` : ""}`}
                     data-testid={`timeline-bar-${item.id}`}
                     className={`absolute z-[2] overflow-hidden text-ellipsis whitespace-nowrap rounded-md px-2 text-left text-sm font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${item.startsLater ? "border border-dashed text-ink" : ""} ${isSelected ? "ring-2 ring-primary" : ""}`}
                     style={{
                        left: `${geo.left}%`, width: `${geo.width}%`, top: PAD + (lanes.get(item.id) ?? 0) * LANE_H, height: LANE_H - 4,
                        opacity: dim ? 0.25 : 1,
                        ...(item.startsLater ? { borderColor: color.fill, background: "transparent" } : { background: color.fill, color: color.ink }),
                     }}
                  >
                     {timeOff.map((leave) => (
                        <span key={leave.id} aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-x border-rose-600/60" data-testid={`timeline-assignment-leave-${item.id}-${leave.id}`}
                           style={{ left: `${(leave.startOff - visibleStart) / visibleSpan * 100}%`, width: `${(leave.endOff - leave.startOff) / visibleSpan * 100}%`, background: HATCH }} />
                     ))}
                     <span className="relative">{item.projectName} · {item.percent}%</span>
                  </button>
               );
            })}
            {person.leave.map((span2) => {
               const geo = barGeometry(span2.startOff, span2.endOff, span);
               return geo && (
                  <div
                     key={span2.id}
                     className="absolute bottom-[3px] rounded-sm"
                     style={{ left: `${geo.left}%`, width: `${geo.width}%`, height: LEAVE_H, background: HATCH }}
                     title={`Approved leave ${span2.label}`}
                     data-testid={`timeline-leave-${span2.id}`}
                  />
               );
            })}
         </div>
      );
   }

   function renderRow(key: string, person: TimelinePerson, items: TimelineItem[], showFree: boolean, testId: string) {
      const { laneOf, count } = assignLanes(items.map((item) => ({ id: item.id, start: Math.max(0, item.startOff), end: Math.min(span, item.endOff ?? span) })));
      const height = Math.max(88, PAD * 2 + count * LANE_H + (person.leave.length > 0 ? LEAVE_H : 0));
      return (
         <div key={key} className="border-b border-slate-100 last:border-0" data-testid={testId}>
            <div className="flex">
            <div className="sticky left-0 z-[3] w-56 shrink-0 border-r border-slate-200 bg-surface px-4 py-3 sm:w-60">
               <Link href={`/resources/${person.userId}`} className="block text-sm font-semibold text-ink hover:text-primary">{person.name}</Link>
               {person.subtitle && <p className="mt-1 text-xs leading-5 text-slate-600">{person.subtitle}</p>}
               <p className="text-xs"><BookedText booked={person.booked} /></p>
               {person.leave.length > 0 && <p className="text-xs font-medium text-rose-700">{person.leave.length} time-off {person.leave.length === 1 ? "period" : "periods"}</p>}
            </div>
            {renderTrack(person, items, showFree, height, laneOf)}
            </div>
            <details className="border-t border-slate-100 bg-slate-50/50 px-4 py-2.5">
               <summary className="w-fit cursor-pointer rounded-md px-1 py-1 text-xs font-medium text-slate-600 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">View working days & contribution</summary>
               <ul className="mt-3 space-y-2" aria-label={`${person.name} project contribution`}>
                  {items.filter((item) => !item.contribution || item.contribution.workingDays > 0).map((item) => <li key={item.id} data-testid={`timeline-contribution-${item.id}`}><ContributionBreakdown item={item} /></li>)}
               </ul>
            </details>
         </div>
      );
   }

   const header = (
      <div className="flex border-b border-slate-100 text-xs text-slate-500">
         <div className="sticky left-0 z-[3] w-56 shrink-0 border-r border-slate-200 bg-surface px-4 py-3 sm:w-60">{view === "person" ? "Person" : "Project / person"}</div>
         <div className="relative h-12 flex-1">
            {ticks.map((tick) => <span key={tick.off} className="absolute top-5 whitespace-nowrap pl-1" style={{ left: `${(tick.off / span) * 100}%` }}>{tick.label}</span>)}
            {todayOff !== null && <span className="absolute top-0 z-[1] -translate-x-1/2 rounded-b bg-primary px-1 text-[10px] font-medium text-white" style={{ left: `${(todayOff / span) * 100}%` }}>Today</span>}
         </div>
      </div>
   );

   return (
      <div className="mt-4">
         <div className="flex flex-wrap items-center gap-2" data-testid="timeline-filters">
            <div className="inline-flex overflow-hidden rounded-xl border border-slate-200 bg-surface text-sm">
               <Link href={nav.prevHref} aria-label="Earlier" className="px-3 py-2 text-slate-600 hover:bg-slate-100">‹</Link>
               <Link href={nav.todayHref} aria-current={nav.onDefaultWindow ? "true" : undefined} className={`border-x border-slate-200 px-3 py-2 font-medium ${nav.onDefaultWindow ? "bg-primary-soft text-primary" : "text-slate-600 hover:bg-slate-100"}`}>Today</Link>
               <Link href={nav.nextHref} aria-label="Later" className="px-3 py-2 text-slate-600 hover:bg-slate-100">›</Link>
            </div>
            <span className="text-sm text-slate-500" data-testid="timeline-range">{nav.rangeText}</span>
            <div className="flex flex-wrap gap-1.5 sm:ml-auto">
               {nav.ranges.map((range) => (
                  <Link key={range.weeks} href={range.href} aria-current={range.active ? "true" : undefined} className={chip(range.active)}>{RANGE_LABEL[range.weeks]}</Link>
               ))}
            </div>
         </div>

         <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
               type="search"
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               placeholder="Find a person"
               aria-label="Find a person"
               className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm sm:w-56"
            />
            <div className="inline-flex overflow-hidden rounded-xl border border-slate-200 bg-surface text-sm" role="group" aria-label="View">
               {(["person", "project", "timeoff"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`px-3 py-2 font-medium ${view === v ? "bg-primary-soft text-primary" : "text-slate-600 hover:bg-slate-100"}`}>
                     {v === "person" ? "By person" : v === "project" ? "By project" : "Time off planner"}
                  </button>
               ))}
            </div>
            {cleared && <button type="button" onClick={() => { setQuery(""); setFocus(null); }} className="text-xs font-medium text-primary hover:underline">Clear</button>}
         </div>

         {legend.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5" data-testid="timeline-legend">
               {legend.map((project) => {
                  const color = projectColor(project.projectId);
                  const active = focus === project.projectId;
                  return (
                     <button
                        key={project.projectId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFocus(active ? null : project.projectId)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${active ? "border-primary bg-primary-soft text-primary" : "border-slate-200 text-slate-600 hover:bg-slate-100"}`}
                     >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color.fill }} />
                        {project.name}
                     </button>
                  );
               })}
            </div>
         )}

         <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
            {[
               { label: "People shown", value: visible.length },
               { label: "Free before the end", value: freeCount },
               { label: "People with time off", value: awayPeople },
            ].map((tile) => (
               <div key={tile.label} className="rounded-xl bg-surface px-3 py-2 shadow-[var(--shadow-card)] sm:px-4 sm:py-3">
                  <p className="text-xs text-slate-500 sm:text-xs">{tile.label}</p>
                  <p className="text-xl font-semibold text-ink sm:text-2xl">{tile.value}</p>
               </div>
            ))}
         </div>

         <section className="mt-4 rounded-2xl border border-rose-200 bg-surface p-4 sm:p-5" aria-labelledby="project-time-off-heading" data-testid="project-time-off-planner">
            <div className="flex flex-wrap items-center justify-between gap-3">
               <div><h2 id="project-time-off-heading" className="text-base font-semibold text-ink">Upcoming time off · {awayPeople} {awayPeople === 1 ? "person" : "people"}</h2><p className="mt-1 text-xs leading-5 text-slate-500">Approved absences overlapping project assignments in the selected period. Choose a project above to plan its coverage.</p></div>
               <button type="button" onClick={() => setView(view === "timeoff" ? "person" : "timeoff")} className="min-h-10 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{view === "timeoff" ? "Back to timeline" : "Plan time off"}</button>
            </div>
            {view === "timeoff" && <div className="mt-4 space-y-3">
               {timeOffRows.map(row => <article key={row.key} className="rounded-xl border border-slate-200 p-4" data-testid="project-time-off-row">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold text-ink">{row.name}</p><p className="mt-1 text-xs text-slate-500">{row.role}</p></div><span className="rounded-lg bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{row.projectName}</span></div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-xs text-slate-500">Approved time off</dt><dd className="mt-1 font-medium text-rose-700">{row.label}</dd></div><div><dt className="text-xs text-slate-500">Working days off in this project</dt><dd className="mt-1 font-semibold text-ink">{row.daysOff === null ? "See assignment breakdown" : `${number(row.daysOff)} days`}</dd></div><div><dt className="text-xs text-slate-500">Available again</dt><dd className="mt-1 font-medium text-emerald-700">{row.resumeLabel ?? "Beyond the selected period"}</dd></div></dl>
                  <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setSelected({ userId: row.userId, itemId: row.itemId })} className="min-h-9 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">View contribution & dates</button><button type="button" onClick={() => { setFocus(row.projectId); setView("project"); }} className="min-h-9 rounded-lg bg-primary-soft px-3 py-2 text-xs font-semibold text-primary">See project coverage</button></div>
               </article>)}
               {timeOffRows.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No upcoming approved time off is visible for these project assignments. Try a longer period or another project.</p>}
               <p className="text-xs text-slate-500">Days off exclude weekends and company holidays and include half days. Assignment percentages stay unchanged during leave. Leave reasons are private.</p>
            </div>}
         </section>

         {view !== "timeoff" && (visible.length === 0 ? (
            <div className="mt-4 rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)]">
               <p className="text-sm text-slate-500" data-testid="timeline-empty">
                  {data.people.length === 0 ? "No assignments fall inside this window for the people you can see." : "No one matches. Clear the search or pick another project."}
               </p>
            </div>
         ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl bg-surface shadow-[var(--shadow-card)]">
               <div className="min-w-[64rem]" data-testid="timeline">
                  {header}
                  {view === "person" ? (
                     visible.map((person) => renderRow(String(person.userId), person, person.items, true, `timeline-row-${person.userId}`))
                  ) : (
                     groups.map((group) => (
                        <div key={group.projectId} data-testid={`timeline-group-${group.projectId}`}>
                           <div className="sticky left-0 flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs font-semibold text-ink">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ background: projectColor(group.projectId).fill }} />
                              {group.name}
                              <span className="font-normal text-slate-500">{peopleText(group.people.length)}</span>
                           </div>
                           {group.people.map(({ person, items }) => renderRow(`${group.projectId}-${person.userId}`, person, items, false, `timeline-row-${group.projectId}-${person.userId}`))}
                        </div>
                     ))
                  )}
               </div>
            </div>
         ))}
         {totalPeople > MAX_TIMELINE_PEOPLE && <p className="mt-2 text-xs text-slate-400">Showing the first {MAX_TIMELINE_PEOPLE} of {totalPeople} people.</p>}

         <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-500" data-testid="timeline-key">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: HATCH }} />Approved time off (hatched inside assignments)</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-dashed border-slate-400" />Starts later</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-emerald-500/40 bg-emerald-500/10" />Free time</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-px bg-primary" />Today</span>
         </div>
         <p className="mt-2 text-xs text-slate-500">Day totals cover each assignment within {nav.rangeText}. Contribution days apply the allocation percentage after approved leave; weekends and company holidays do not count.</p>

         {picked && pickedItem && (
            <div className="sticky bottom-3 z-30 mt-4 max-w-xl rounded-2xl border border-slate-200 bg-surface p-4 shadow-[0_8px_30px_rgba(0,0,0,.18)]" role="dialog" aria-label="Assignment details" data-testid="timeline-details">
               <p className="text-sm font-semibold text-ink">{picked.name} on {pickedItem.projectName}</p>
               <p className="mt-1 text-xs text-slate-500">
                  {pickedItem.percent}% of their time
                  {pickedItem.teamLead ? ` · Team Lead ${pickedItem.teamLead}` : ""}
                  {` · ${pickedItem.startLabel} to ${pickedItem.endLabel ?? "no end date"}`}
               </p>
               <ContributionBreakdown item={pickedItem} detailed />
               {timeOffSegments(pickedItem, picked.leave, span).length > 0 && (
                  <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                     <p className="font-semibold">Time off during this assignment</p>
                     <ul className="mt-1 space-y-1">{timeOffSegments(pickedItem, picked.leave, span).map((leave) => <li key={leave.id}>{leave.label}{leave.resumeLabel ? ` · Available again ${leave.resumeLabel}` : ""}</li>)}</ul>
                     <p className="mt-2">The project allocation continues during time off.</p>
                  </div>
               )}
               <div className="mt-3 flex gap-2">
                  <Link href={`/resources/${picked.userId}`} className="rounded-xl bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-hover">Open {picked.name.split(" ")[0]}</Link>
                  <button type="button" onClick={() => setSelected(null)} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200">Close</button>
               </div>
            </div>
         )}
      </div>
   );
}
