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
   type TimelineData,
   type TimelineItem,
   type TimelinePerson,
} from "@/lib/timelineView";
import { projectColor } from "@/lib/project/colors";

export interface TimelineNav {
   rangeText: string;
   prevHref: string;
   nextHref: string;
   todayHref: string;
   onDefaultWindow: boolean;
   ranges: { weeks: number; href: string; active: boolean }[];
}

const LANE_H = 28;
const PAD = 6;
const LEAVE_H = 8;
const RANGE_LABEL: Record<number, string> = { 4: "1 month", 12: "3 months", 26: "6 months" };

const chip = (active: boolean) =>
   `rounded-full px-3 py-1 text-xs font-medium transition ${active ? "bg-primary text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;
const HATCH = "repeating-linear-gradient(135deg, rgba(225,29,72,.55) 0 3px, rgba(225,29,72,.18) 3px 6px)";

function BookedText({ booked }: { booked: number }) {
   const state = bookedClass(booked);
   return <span className={state === "over" ? "font-medium text-rose-600" : "text-slate-500"}>{booked}% booked{state === "over" ? " · over" : ""}</span>;
}

export default function AssignmentTimeline({ data, nav, totalPeople }: { data: TimelineData; nav: TimelineNav; totalPeople: number }) {
   const [query, setQuery] = useState("");
   const [focus, setFocus] = useState<number | null>(null);
   const [view, setView] = useState<"person" | "project">("person");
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
   const leaveCount = visible.reduce((sum, person) => sum + person.leave.length, 0);
   const groups = useMemo(() => groupByProject(visible).filter((group) => focus === null || group.projectId === focus), [visible, focus]);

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
                     className="absolute flex items-center overflow-hidden whitespace-nowrap rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-600"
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
               return (
                  <button
                     key={item.id}
                     type="button"
                     onClick={() => setSelected(isSelected ? null : { userId: person.userId, itemId: item.id })}
                     aria-label={`${person.name} on ${item.projectName}, ${item.percent}%`}
                     aria-pressed={isSelected}
                     title={itemLabel(item, span)}
                     data-testid={`timeline-bar-${item.id}`}
                     className={`absolute z-[2] overflow-hidden text-ellipsis whitespace-nowrap rounded-md px-2 text-left text-[11px] font-medium transition-opacity ${item.startsLater ? "border border-dashed text-ink" : ""} ${isSelected ? "ring-2 ring-primary" : ""}`}
                     style={{
                        left: `${geo.left}%`, width: `${geo.width}%`, top: PAD + (lanes.get(item.id) ?? 0) * LANE_H, height: LANE_H - 4,
                        opacity: dim ? 0.25 : 1,
                        ...(item.startsLater ? { borderColor: color.fill, background: "transparent" } : { background: color.fill, color: color.ink }),
                     }}
                  >
                     {itemLabel(item, span)}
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
      const height = Math.max(56, PAD * 2 + count * LANE_H + (person.leave.length > 0 ? LEAVE_H : 0));
      return (
         <div key={key} className="flex border-b border-slate-100 last:border-0" data-testid={testId}>
            <div className="sticky left-0 z-[3] w-40 shrink-0 bg-surface px-4 py-2 sm:w-48">
               <Link href={`/resources/${person.userId}`} className="block truncate text-sm font-medium text-ink hover:text-primary">{person.name}</Link>
               {person.subtitle && <p className="truncate text-[11px] text-slate-500">{person.subtitle}</p>}
               <p className="text-[11px]"><BookedText booked={person.booked} /></p>
            </div>
            {renderTrack(person, items, showFree, height, laneOf)}
         </div>
      );
   }

   const header = (
      <div className="flex border-b border-slate-100 text-[11px] text-slate-500">
         <div className="sticky left-0 z-[3] w-40 shrink-0 bg-surface px-4 py-2 sm:w-48">{view === "person" ? "Person" : "Project / person"}</div>
         <div className="relative h-8 flex-1">
            {ticks.map((tick) => <span key={tick.off} className="absolute top-2 whitespace-nowrap pl-1" style={{ left: `${(tick.off / span) * 100}%` }}>{tick.label}</span>)}
            {todayOff !== null && <span className="absolute top-0 z-[1] -translate-x-1/2 rounded-b bg-primary px-1 text-[9px] font-medium text-white" style={{ left: `${(todayOff / span) * 100}%` }}>Today</span>}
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
               {(["person", "project"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`px-3 py-2 font-medium ${view === v ? "bg-primary-soft text-primary" : "text-slate-600 hover:bg-slate-100"}`}>
                     {v === "person" ? "By person" : "By project"}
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
               { label: "Leave periods", value: leaveCount },
            ].map((tile) => (
               <div key={tile.label} className="rounded-xl bg-surface px-3 py-2 shadow-[var(--shadow-card)] sm:px-4 sm:py-3">
                  <p className="text-[11px] text-slate-500 sm:text-xs">{tile.label}</p>
                  <p className="text-xl font-semibold text-ink sm:text-2xl">{tile.value}</p>
               </div>
            ))}
         </div>

         {visible.length === 0 ? (
            <div className="mt-4 rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)]">
               <p className="text-sm text-slate-500" data-testid="timeline-empty">
                  {data.people.length === 0 ? "No assignments fall inside this window for the people you can see." : "No one matches. Clear the search or pick another project."}
               </p>
            </div>
         ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl bg-surface shadow-[var(--shadow-card)]">
               <div className="min-w-[44rem]" data-testid="timeline">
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
         )}
         {totalPeople > MAX_TIMELINE_PEOPLE && <p className="mt-2 text-xs text-slate-400">Showing the first {MAX_TIMELINE_PEOPLE} of {totalPeople} people.</p>}

         <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-500" data-testid="timeline-key">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-5 rounded-sm" style={{ background: HATCH }} />Approved leave</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-dashed border-slate-400" />Starts later</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-emerald-500/40 bg-emerald-500/10" />Free time</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-px bg-primary" />Today</span>
         </div>

         {picked && pickedItem && (
            <div className="sticky bottom-3 z-30 mt-4 max-w-xl rounded-2xl border border-slate-200 bg-surface p-4 shadow-[0_8px_30px_rgba(0,0,0,.18)]" role="dialog" aria-label="Assignment details" data-testid="timeline-details">
               <p className="text-sm font-semibold text-ink">{picked.name} on {pickedItem.projectName}</p>
               <p className="mt-1 text-xs text-slate-500">
                  {pickedItem.percent}% of their time
                  {pickedItem.teamLead ? ` · Team Lead ${pickedItem.teamLead}` : ""}
                  {` · ${pickedItem.startLabel} to ${pickedItem.endLabel ?? "no end date"}`}
               </p>
               <div className="mt-3 flex gap-2">
                  <Link href={`/resources/${picked.userId}`} className="rounded-xl bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-hover">Open {picked.name.split(" ")[0]}</Link>
                  <button type="button" onClick={() => setSelected(null)} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200">Close</button>
               </div>
            </div>
         )}
      </div>
   );
}
