"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type DragEvent } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import { applyBoardChange, revertBoardChange } from "@/app/resources/boardActions";
import {
   COLUMN_LIMIT,
   collapseCards,
   filtersActive,
   firstName,
   fullTimePeople,
   isOverloaded,
   matchesFilters,
   openRequestText,
   peopleCountText,
   shortDate,
   sortColumnCards,
   sortRoomPeople,
   type BoardActionResult,
   type BoardCard,
   type BoardColumn,
   type BoardFilters,
   type BoardPerson,
   type PanelMode,
} from "@/lib/allocationBoardView";

interface Props {
   people: BoardPerson[];
   columns: BoardColumn[];
   disciplines: { value: string; label: string }[];
   canAssign: boolean;
   canMove: boolean;
   todayIso: string;
}

interface DragState {
   userId: number;
   assignmentId: number | null;
   canMove: boolean;
   canRelease: boolean;
}

interface PanelState {
   userId: number;
   assignmentId: number | null;
   target: number | "release";
   percent: string;
   leadId: number | null;
   date: string;
   error?: string;
}

interface ToastState {
   message: string;
   note?: string;
   undo?: { assignmentId: number; kind: "transfer" | "release" };
   error?: boolean;
}

const field = "h-9 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm text-ink focus:border-primary focus:outline-none";
const chipClass = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${active ? "bg-primary text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;

export default function AllocationBoard({ people, columns, disciplines, canAssign, canMove, todayIso }: Props) {
   const [filters, setFilters] = useState<BoardFilters>({ query: "", discipline: null, overloadedOnly: false });
   const [expanded, setExpanded] = useState<Set<number>>(new Set());
   const [drag, setDrag] = useState<DragState | null>(null);
   // Native drag events can arrive before React commits the drag-start render.
   const dragRef = useRef<DragState | null>(null);
   const [over, setOver] = useState<number | "room" | null>(null);
   const [panel, setPanel] = useState<PanelState | null>(null);
   const [hint, setHint] = useState<string | null>(null);
   const [toast, setToast] = useState<ToastState | null>(null);
   const [pending, startTransition] = useTransition();
   const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
   const panelRef = useRef<HTMLDivElement | null>(null);

   const peopleById = useMemo(() => new Map(people.map((p) => [p.userId, p])), [people]);
   const columnsById = useMemo(() => new Map(columns.map((c) => [c.projectId, c])), [columns]);
   const cardsById = useMemo(() => {
      const map = new Map<number, BoardCard>();
      for (const column of columns) for (const card of column.cards) map.set(card.assignmentId, card);
      return map;
   }, [columns]);
   const projectsOf = useMemo(() => {
      const map = new Map<number, Set<number>>();
      for (const column of columns) {
         for (const card of column.cards) {
            const set = map.get(card.userId) ?? new Set<number>();
            set.add(column.projectId);
            map.set(card.userId, set);
         }
      }
      return map;
   }, [columns]);
   const totals = useMemo(() => new Map(people.map((p) => [p.userId, p.total])), [people]);
   const names = useMemo(() => new Map(people.map((p) => [p.userId, p.name])), [people]);
   const room = useMemo(() => sortRoomPeople(people.filter((person) => person.total === 0)), [people]);
   const disciplineChips = disciplines.filter((d) => people.some((p) => p.discipline === d.value));
   const showTools = filtersActive(filters);

   const panelKey = panel ? `${panel.userId}-${panel.assignmentId}-${panel.target}` : "";
   useEffect(() => {
      if (panelKey) panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
   }, [panelKey]);

   function showToast(next: ToastState) {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast(next);
      toastTimer.current = setTimeout(() => setToast(null), next.undo ? 12000 : 6000);
   }

   function leadFor(column: BoardColumn, preferred: number | null): number | null {
      if (preferred !== null && column.teamLeads.some((lead) => lead.userId === preferred)) return preferred;
      return column.teamLeads[0]?.userId ?? null;
   }

   function targetsFor(userId: number): BoardColumn[] {
      const on = projectsOf.get(userId);
      return columns.filter((c) => c.assignable && !on?.has(c.projectId));
   }

   function openPanel(userId: number, assignmentId: number | null, target: number | "release") {
      const person = peopleById.get(userId);
      if (!person) return;
      setHint(null);
      const card = assignmentId !== null ? cardsById.get(assignmentId) ?? null : null;
      if (target === "release") {
         setPanel({ userId, assignmentId, target, percent: String(card?.percent ?? 0), leadId: null, date: card?.releaseDefault ?? todayIso });
         return;
      }
      const column = columnsById.get(target);
      if (!column) return;
      setPanel({
         userId,
         assignmentId,
         target,
         percent: String(card ? card.percent : Math.max(1, Math.min(100, 100 - person.total))),
         leadId: leadFor(column, card?.teamLeadUserId ?? null),
         date: card ? card.moveMin : todayIso,
      });
   }

   function openFromButton(userId: number, assignmentId: number | null) {
      const first = firstName(peopleById.get(userId)?.name ?? "");
      const options = targetsFor(userId);
      const card = assignmentId !== null ? cardsById.get(assignmentId) ?? null : null;
      if (options.length > 0) return openPanel(userId, assignmentId, options[0].projectId);
      if (card?.canRelease) return openPanel(userId, assignmentId, "release");
      setHint(`No project can take ${first} right now.`);
   }

   function handleDrop(target: number | "room", dragged: DragState | null) {
      setDrag(null);
      setOver(null);
      if (!dragged) return;
      const person = peopleById.get(dragged.userId);
      if (!person) return;
      const first = firstName(person.name);
      if (target === "room") {
         if (dragged.assignmentId === null) return;
         if (!dragged.canRelease) return setHint(`You can't release ${first}.`);
         return openPanel(dragged.userId, dragged.assignmentId, "release");
      }
      const column = columnsById.get(target);
      if (!column) return;
      if (projectsOf.get(dragged.userId)?.has(target)) return setHint(`${first} is already on ${column.name}.`);
      if (!column.assignable) return setHint(`${column.name} can't take people yet. It needs a Development Manager and a Team Lead.`);
      if (dragged.assignmentId !== null) {
         if (!dragged.canMove) return setHint(`You can't move ${first}.`);
      } else if (!canAssign) {
         return setHint(`You can't assign people.`);
      }
      openPanel(dragged.userId, dragged.assignmentId, target);
   }

   function submit() {
      if (!panel) return;
      const person = peopleById.get(panel.userId);
      const kind: PanelMode = panel.assignmentId === null ? "assign" : panel.target === "release" ? "release" : "move";
      startTransition(async () => {
         let result: BoardActionResult;
         try {
            result = await applyBoardChange({
               kind,
               userId: panel.userId,
               assignmentId: panel.assignmentId,
               targetProjectId: typeof panel.target === "number" ? panel.target : null,
               teamLeadUserId: panel.leadId,
               percent: Number(panel.percent),
               date: panel.date,
            });
         } catch {
            setPanel({ ...panel, error: "Something went wrong. Please try again." });
            return;
         }
         if (result.ok) {
            setPanel(null);
            const immediate = kind !== "release" && panel.date <= todayIso;
            showToast({
               message: result.message,
               undo: result.undo,
               note: immediate ? `Changes that start today can't be undone here. Use Move to put ${firstName(person?.name ?? "")} back.` : undefined,
            });

         } else {
            setPanel({ ...panel, error: result.error });
         }
      });
   }

   function revert(assignmentId: number, kind: "transfer" | "release") {
      startTransition(async () => {
         const result = await revertBoardChange({ assignmentId, kind });
         showToast(result.ok ? { message: result.message } : { message: "error" in result ? result.error : "Could not undo.", error: true });
      });
   }

   const dragProps = (state: DragState | null, label: string) => ({
      draggable: state !== null,
      onDragStart: (event: DragEvent) => {
         if (!state) return;
         event.dataTransfer.setData("text/plain", label);
         event.dataTransfer.setData("application/x-xone-board-person", String(state.userId));
         event.dataTransfer.effectAllowed = "move";
         dragRef.current = state;
         setDrag(state);
         setHint(null);
      },
      onDragEnd: () => {
         dragRef.current = null;
         setDrag(null);
         setOver(null);
      },
   });

   function handleDragOver(event: DragEvent, target: number | "room") {
      const dragged = dragRef.current;
      if (!dragged || (target === "room" && !dragged.canRelease)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      if (over !== target) setOver(target);
   }

   function handleDragLeave(event: DragEvent, target: number | "room") {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver((current) => (current === target ? null : current));
   }

   function handleBoardDrop(event: DragEvent, target: number | "room") {
      event.preventDefault();
      event.stopPropagation();
      const dragged = dragRef.current;
      dragRef.current = null;
      handleDrop(target, dragged);
   }

   const panelPerson = panel ? peopleById.get(panel.userId) ?? null : null;
   const panelCard = panel && panel.assignmentId !== null ? cardsById.get(panel.assignmentId) ?? null : null;
   const panelMode: PanelMode | null = panel ? (panel.assignmentId === null ? "assign" : panel.target === "release" ? "release" : "move") : null;
   const panelOptions = panel && panelPerson ? targetsFor(panelPerson.userId) : [];
   const panelColumn = panel && typeof panel.target === "number" ? columnsById.get(panel.target) ?? null : null;
   const percentValid = true;
   const booked = panelMode === "release" && (projectsOf.get(panelPerson?.userId ?? -1)?.size ?? 0) <= 1 ? 0 : 100;
   const dateMin = panelMode === "assign" ? todayIso : panelMode === "release" ? panelCard?.releaseMin : panelCard?.moveMin;
   const canSubmit = Boolean(panel && panelMode && panel.date && (!dateMin || panel.date >= dateMin) && (panelMode === "release" || (percentValid && panel.leadId !== null)));
   const first = panelPerson ? firstName(panelPerson.name) : "";
   const submitLabel = panelMode === "release" ? `Release ${first}` : panelMode === "assign" ? "Assign" : `Move ${first}`;

   return (
      <div data-testid="allocation-board">
         <div className="flex flex-wrap items-center gap-2" data-testid="board-tools">
            <input
               type="search"
               value={filters.query}
               onChange={(event) => setFilters({ ...filters, query: event.target.value })}
               placeholder="Find a person or role"
               aria-label="Find a person or role"
               className="h-9 w-full rounded-lg border border-slate-200 bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none sm:w-60"
            />
            {disciplineChips.map((d) => (
               <button key={d.value} type="button" aria-pressed={filters.discipline === d.value} className={chipClass(filters.discipline === d.value)} onClick={() => setFilters({ ...filters, discipline: filters.discipline === d.value ? null : d.value })}>
                  {d.label}
               </button>
            ))}
            <button type="button" aria-pressed={filters.overloadedOnly} className={chipClass(filters.overloadedOnly)} onClick={() => setFilters({ ...filters, overloadedOnly: !filters.overloadedOnly })}>
               Overloaded only
            </button>
            {showTools && (
               <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setFilters({ query: "", discipline: null, overloadedOnly: false })}>
                  Clear
               </button>
            )}
         </div>

         <section
            aria-label="People to assign"
            data-testid="board-room"
            onDragOver={(event) => handleDragOver(event, "room")}
            onDragLeave={(event) => handleDragLeave(event, "room")}
            onDrop={(event) => handleBoardDrop(event, "room")}
            className={`mt-3 rounded-xl border border-dashed p-3 transition ${over === "room" ? "border-primary bg-primary/10" : "border-slate-300 bg-slate-50/60"}`}
         >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
               <h2 className="text-sm font-semibold text-ink">People to assign <span className="font-normal text-slate-500">({room.length})</span></h2>
               <p className="text-xs text-slate-500">Drag someone onto a project to assign them, or tap ⇄ on their name. Drop a person here to release them.</p>
            </div>
            <div className="mt-2 flex max-h-64 flex-wrap gap-2 overflow-y-auto p-1" tabIndex={0} aria-label="Resources">
               {room.map((p) => {
                  const dim = !matchesFilters(p, filters);
                  return (
                     <div
                        key={p.userId}
                        {...dragProps(canAssign ? { userId: p.userId, assignmentId: null, canMove: false, canRelease: false } : null, p.name)}
                        data-testid={`room-person-${p.userId}`}
                        className={`flex select-none items-center gap-2 rounded-lg border border-slate-200 bg-surface py-1.5 pl-2 pr-1 text-sm shadow-[var(--shadow-card)] transition ${canAssign ? "cursor-grab active:cursor-grabbing" : ""} ${dim ? "opacity-25" : ""} ${drag?.userId === p.userId ? "opacity-50" : ""}`}
                     >
                        <Avatar name={p.name} size={22} />
                        <span className="font-medium text-ink">{p.name}</span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Unassigned</span>
                        {canAssign && (
                           <button type="button" aria-label={`Assign ${p.name} to a project`} title="Assign to a project" onClick={() => openFromButton(p.userId, null)} className="rounded-md px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">⇄</button>
                        )}
                     </div>
                  );
               })}
               {room.length === 0 && <p className="text-sm text-slate-500">No unassigned people in your current view.</p>}
            </div>
         </section>

         <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="board-columns">
            {columns.map((column) => {
               const sorted = sortColumnCards(column.cards, totals, names);
               const arriving = sorted.filter((card) => card.starts);
               const collapsed = collapseCards(sorted.filter((card) => !card.starts), expanded.has(column.projectId));
               const shown = [...collapsed.shown, ...arriving];
               const hidden = collapsed.hidden;
               const current = column.cards.filter((card) => !card.starts);
               const accepts = column.assignable && Boolean(drag);
               const ghost = panel && panel.target === column.projectId && panelPerson ? panelPerson : null;
               return (
                  <section
                     key={column.projectId}
                     aria-label={column.name}
                     data-testid={`board-column-${column.projectId}`}
                     onDragOver={(event) => handleDragOver(event, column.projectId)}
                     onDragLeave={(event) => handleDragLeave(event, column.projectId)}
                     onDrop={(event) => handleBoardDrop(event, column.projectId)}
                     className={`min-w-0 rounded-xl border bg-surface p-3 transition ${over === column.projectId ? (accepts ? "border-primary bg-primary/5" : "border-rose-300") : "border-slate-200"}`}
                  >
                     <header className="border-b border-slate-100 pb-2">
                        <div className="flex items-start justify-between gap-2">
                           <h3 className="min-w-0 truncate text-sm font-semibold text-ink" title={column.name}>{column.name}</h3>
                           {column.openRequests > 0 && (
                              <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700" title={column.openRequestRoles.join(", ")}>
                                 {openRequestText(column.openRequests)}
                              </span>
                           )}
                        </div>
                        {(column.leadsText || column.datesText) && (
                           <p className="mt-0.5 truncate text-xs text-slate-500">{[column.leadsText, column.datesText].filter(Boolean).join(" · ")}</p>
                        )}
                        <p className="mt-0.5 text-xs text-slate-400">
                           {peopleCountText(column.peopleCount ?? current.length)} including leadership · {fullTimePeople(current.map((c) => c.percent))} full-time people allocated
                        </p>
                     </header>
                     {drag && column.assignable && !projectsOf.get(drag.userId)?.has(column.projectId) && (
                        <p className="mt-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-3 py-2 text-center text-xs font-medium text-primary">Drop here to assign {firstName(peopleById.get(drag.userId)?.name ?? "person")}</p>
                     )}

                     <ul className="mt-2 space-y-2">
                        {shown.map((card) => {
                           const person = peopleById.get(card.userId);
                           if (!person) return null;
                           const total = person.total;
                           const overloaded = isOverloaded(total);
                           const dim = !matchesFilters(person, filters);
                           const draggable = (card.canMove || card.canRelease) && !card.starts;
                           return (
                              <li
                                 key={card.key}
                                 {...dragProps(draggable ? { userId: card.userId, assignmentId: card.assignmentId, canMove: card.canMove, canRelease: card.canRelease } : null, person.name)}
                                 data-testid={`board-card-${card.assignmentId}`}
                                 className={`rounded-lg border bg-surface p-2 text-sm transition ${overloaded ? "border-l-4 border-slate-200 border-l-rose-500" : "border-slate-200"} ${card.starts ? "border-dashed" : ""} ${draggable ? "cursor-grab active:cursor-grabbing" : ""} ${dim ? "opacity-25" : ""} ${drag?.assignmentId === card.assignmentId ? "opacity-50" : ""}`}
                              >
                                 <div className="flex items-center gap-2">
                                    <Avatar name={person.name} size={24} />
                                    <div className="min-w-0 flex-1">
                                       <Link href={`/resources/${card.userId}`} draggable={false} className="block truncate font-medium text-ink hover:text-primary">{person.name}</Link>
                                       <p className="truncate text-xs text-slate-500">{person.subtitle}</p>
                                    </div>
                                    <span className="shrink-0 text-sm font-semibold text-ink">{card.percent}%</span>
                                    {draggable && (
                                       <button type="button" aria-label={`Move ${person.name} to another project`} title="Move to another project" onClick={() => openFromButton(card.userId, card.assignmentId)} className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">⇄</button>
                                    )}
                                 </div>
                                 {overloaded && <p className="mt-1 text-xs font-medium text-rose-600">Total {total}% · overloaded</p>}
                                 {(card.timeOff?.length ?? 0) > 0 && (
                                    <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2" aria-label={`${person.name} time off during assignment`}>
                                       {card.timeOff!.map((leave) => (
                                          <li key={leave.id} className="rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700">Time off · {leave.label}</li>
                                       ))}
                                    </ul>
                                 )}
                                 {card.starts && (
                                    <p className="mt-1 flex items-center gap-2 text-xs text-sky-700">
                                       <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium">Starts {shortDate(card.starts.on)}</span>
                                       {card.starts.cancelAssignmentId !== null && canMove && (
                                          <button type="button" disabled={pending} onClick={() => revert(card.starts!.cancelAssignmentId!, "transfer")} className="font-medium text-slate-500 underline hover:text-slate-800">Cancel</button>
                                       )}
                                    </p>
                                 )}
                                 {card.leaves && (
                                    <p className="mt-1 flex items-center gap-2 text-xs text-amber-700">
                                       <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium">Leaves {shortDate(card.leaves.on)}{card.leaves.toProject ? ` for ${card.leaves.toProject}` : ""}</span>
                                       {(card.leaves.revert === "transfer" ? canMove : card.canRelease) && (
                                          <button type="button" disabled={pending} onClick={() => revert(card.assignmentId, card.leaves!.revert)} className="font-medium text-slate-500 underline hover:text-slate-800">Keep</button>
                                       )}
                                    </p>
                                 )}
                              </li>
                           );
                        })}
                        {ghost && (
                           <li className="flex items-center gap-2 rounded-lg border border-dashed border-primary bg-primary/5 p-2 text-sm text-primary" data-testid="ghost-card">
                              <Avatar name={ghost.name} size={24} />
                              <span className="min-w-0 flex-1 truncate font-medium">{ghost.name}</span>
                              <span className="font-semibold">Automatic</span>
                           </li>
                        )}
                        {column.cards.length === 0 && !ghost && (
                           <li className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">
                              {column.assignable ? "No one yet. Drop a person here." : "Needs a Development Manager and a Team Lead first."}
                           </li>
                        )}
                     </ul>
                     {(hidden > 0 || (expanded.has(column.projectId) && sorted.length - arriving.length > COLUMN_LIMIT + 1)) && (
                        <button
                           type="button"
                           className="mt-2 text-xs font-medium text-primary hover:underline"
                           onClick={() => setExpanded((prev) => {
                              const next = new Set(prev);
                              if (next.has(column.projectId)) next.delete(column.projectId);
                              else next.add(column.projectId);
                              return next;
                           })}
                        >
                           {hidden > 0 ? `+${hidden} more` : "Show less"}
                        </button>
                     )}
                  </section>
               );
            })}
            {columns.length === 0 && <p className="col-span-full rounded-xl border border-slate-200 bg-surface p-6 text-center text-sm text-slate-500">No projects to show yet.</p>}
         </div>

         {hint && (
            <p role="status" className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" data-testid="board-hint">
               <span>{hint}</span>
               <button type="button" onClick={() => setHint(null)} className="text-xs font-medium underline">Dismiss</button>
            </p>
         )}

         {panel && panelPerson && panelMode && (
            <div ref={panelRef} role="group" aria-label={`Change for ${panelPerson.name}`} className="mt-3 rounded-xl border border-primary/40 bg-surface p-4 shadow-[var(--shadow-card)]" data-testid="board-panel">
               <div className="flex items-center gap-2">
                  <Avatar name={panelPerson.name} size={28} />
                  <div>
                     <p className="text-sm font-semibold text-ink">{panelPerson.name}</p>
                     <p className="text-xs text-slate-500">{panelPerson.subtitle}</p>
                  </div>
               </div>
               <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-xs font-medium text-slate-600">
                     {panelMode === "assign" ? "Assign to" : "Move to"}
                     <select
                        className={`${field} mt-1`}
                        value={panel.target === "release" ? "release" : String(panel.target)}
                        onChange={(event) => {
                           const value = event.target.value;
                           if (value === "release") setPanel({ ...panel, target: "release", date: panelCard?.releaseDefault ?? todayIso, error: undefined });
                           else {
                              const column = columnsById.get(Number(value));
                              setPanel({ ...panel, target: Number(value), leadId: column ? leadFor(column, panelCard?.teamLeadUserId ?? null) : null, date: panelMode === "assign" ? todayIso : panelCard?.moveMin ?? todayIso, percent: panel.target === "release" ? String(panelCard?.percent ?? 100) : panel.percent, error: undefined });
                           }
                        }}
                     >
                        {panelOptions.map((c) => <option key={c.projectId} value={c.projectId}>{c.name}</option>)}
                        {panelMode !== "assign" && panelCard?.canRelease && <option value="release">No project (release)</option>}
                     </select>
                  </label>
                  {panelMode !== "release" && (
                     <p className="text-xs text-slate-500">Allocation is shared equally across assigned projects.</p>
                  )}
                  {panelMode !== "release" && panelColumn && (
                     <label className="text-xs font-medium text-slate-600">
                        Team Lead
                        <select className={`${field} mt-1`} value={panel.leadId ?? ""} onChange={(event) => setPanel({ ...panel, leadId: Number(event.target.value), error: undefined })}>
                           {panelColumn.teamLeads.map((lead) => <option key={lead.userId} value={lead.userId}>{lead.name}</option>)}
                        </select>
                     </label>
                  )}
                  <label className="text-xs font-medium text-slate-600">
                     {panelMode === "release" ? "Leaves on" : "Starts on"}
                     <input type="date" max={panelMode === "release" ? panelCard?.releaseMax : undefined} min={dateMin} className={`${field} mt-1`} value={panel.date} onChange={(event) => setPanel({ ...panel, date: event.target.value, error: undefined })} />
                  </label>
               </div>

               <p className="mt-3 text-sm text-slate-600" data-testid="panel-booked">
                  Booked: <span className="font-medium text-ink">{panelPerson.total}%</span> → <span className={`font-medium ${booked > 100 ? "text-rose-600" : "text-ink"}`}>{booked}%</span>
               </p>
               {panel.error && <p className="mt-1 text-sm text-rose-600" role="alert">{panel.error}</p>}

               <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" disabled={!canSubmit || pending} onClick={submit} className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary transition hover:opacity-90 disabled:opacity-50">
                     {pending ? "Saving…" : submitLabel}
                  </button>
                  <button type="button" onClick={() => setPanel(null)} className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                  <span className="text-xs text-slate-400">Nothing is saved until you press the button.</span>
               </div>
            </div>
         )}

         {toast && (
            <div role="status" className={`fixed bottom-4 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ${toast.error ? "bg-rose-600 text-white" : "bg-slate-900 text-white"}`} data-testid="board-toast">
               <span>
                  {toast.message}
                  {toast.note && <span className="mt-0.5 block text-xs opacity-70">{toast.note}</span>}
               </span>
               {toast.undo && (
                  <button type="button" disabled={pending} onClick={() => { const undo = toast.undo!; setToast(null); revert(undo.assignmentId, undo.kind); }} className="shrink-0 font-semibold underline">Undo</button>
               )}
               <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="shrink-0 opacity-70 hover:opacity-100">✕</button>
            </div>
         )}
      </div>
   );
}
