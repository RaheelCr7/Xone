"use client";

import { useState, type DragEvent } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { removeProjectMemberAction } from "@/app/admin/projects/[projectId]/actions";

export interface BoardCard {
   assignmentId: number;
   userId: number;
   name: string;
   allocation: number;
   role: string | null;
   until: string;
   shared: boolean;
   future: boolean;
   releasing: boolean;
   continues: boolean;
   movable: boolean;
   manageHref: string | null;
   removable?: boolean;
}

export interface BoardColumn {
   key: string;
   title: string;
   leadUserId: number | null;
   leadName: string | null;
   cards: BoardCard[];
}

interface Pending {
   card: BoardCard;
   target: BoardColumn;
}

const MIME = "application/x-xone-assignment";

export default function TeamBoard({
   projectId,
   columns,
   today,
   canMove,
   changeAction,
}: {
   projectId: number;
   columns: BoardColumn[];
   today: string;
   canMove: boolean;
   changeAction: (formData: FormData) => Promise<void>;
}) {
   const [dragId, setDragId] = useState<number | null>(null);
   const [overKey, setOverKey] = useState<string | null>(null);
   const [pending, setPending] = useState<Pending | null>(null);

   const targets = columns.filter((c) => c.leadUserId !== null);
   const cardById = new Map(columns.flatMap((c) => c.cards.map((card) => [card.assignmentId, { card, column: c }] as const)));

   function ask(card: BoardCard, target: BoardColumn) {
      setPending({ card, target });
   }

   function onDrop(event: DragEvent, column: BoardColumn) {
      event.preventDefault();
      setOverKey(null);
      setDragId(null);
      const id = Number(event.dataTransfer.getData(MIME));
      const hit = cardById.get(id);
      if (!hit || !hit.card.movable || column.leadUserId === null || hit.column.key === column.key) return;
      ask(hit.card, column);
   }

   return (
      <>
         <div className="flex gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] md:overflow-visible" data-testid="team-board">
            {columns.map((column) => {
               const total = column.cards.filter((c) => !c.future).reduce((sum, c) => sum + c.allocation, 0);
               const droppable = canMove && column.leadUserId !== null && dragId !== null && cardById.get(dragId)?.column.key !== column.key;
               return (
                  <section
                     key={column.key}
                     data-testid="team-group"
                     aria-label={column.title}
                     onDragOver={(event) => {
                        if (!droppable) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setOverKey(column.key);
                     }}
                     onDragLeave={() => setOverKey((k) => (k === column.key ? null : k))}
                     onDrop={(event) => onDrop(event, column)}
                     className={`w-72 shrink-0 rounded-2xl border bg-slate-50 p-3 transition md:w-auto ${
                        overKey === column.key ? "border-primary bg-primary/10 ring-2 ring-primary/30" : droppable ? "border-dashed border-primary/50" : "border-slate-200"
                     }`}
                  >
                     <header className="flex items-center gap-2">
                        {column.leadName ? <Avatar name={column.leadName} size={32} /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-slate-500">?</span>}
                        <div className="min-w-0 flex-1">
                           <p className="truncate text-sm font-semibold text-ink">{column.leadName ?? column.title}</p>
                           <p className="truncate text-xs text-slate-500">
                              {column.leadName ? `${column.title} · team lead` : "No current team lead"}
                           </p>
                        </div>
                        <Badge variant="neutral">{column.cards.length}</Badge>
                     </header>
                     <p className="mt-1 text-xs text-slate-400">{Math.round(total) / 100} full-time equivalents</p>

                     <ul className="mt-3 space-y-2">
                        {column.cards.map((card) => (
                           <li
                              key={card.assignmentId}
                              draggable={canMove && card.movable}
                              onDragStart={(event) => {
                                 event.dataTransfer.setData(MIME, String(card.assignmentId));
                                 event.dataTransfer.effectAllowed = "move";
                                 setDragId(card.assignmentId);
                              }}
                              onDragEnd={() => {
                                 setDragId(null);
                                 setOverKey(null);
                              }}
                              data-testid="board-card"
                              data-assignment-id={card.assignmentId}
                              className={`rounded-xl border border-slate-200 bg-surface p-3 shadow-sm ${canMove && card.movable ? "cursor-grab active:cursor-grabbing" : ""} ${dragId === card.assignmentId ? "opacity-40" : ""}`}
                           >
                              <div className="flex items-start gap-2">
                                 <Avatar name={card.name} size={28} />
                                 <div className="min-w-0 flex-1">
                                    <Link href={`/resources/${card.userId}`} className="block truncate text-sm font-medium text-ink hover:text-primary">{card.name}</Link>
                                    <p className="truncate text-xs text-slate-500">{card.role ?? "No project role"}</p>
                                 </div>
                                 <span className="text-sm font-semibold text-ink">{card.allocation}%</span>
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                 {card.shared && <Badge variant="warning">Shared</Badge>}
                                 {card.future && <Badge variant="neutral">Future</Badge>}
                                 {card.releasing && <Badge variant="warning">Leaving {card.until}</Badge>}
                                 {card.continues && <Badge variant="neutral">Moving team lead</Badge>}
                                 {!card.releasing && !card.future && !card.continues && <span className="text-xs text-slate-400">{card.until === "Ongoing" ? "Ongoing" : `Until ${card.until}`}</span>}
                              </div>
                              {(canMove && card.movable) || card.manageHref ? (
                                 <div className="mt-2 flex items-center gap-2">
                                    {canMove && card.movable && targets.length > 1 && (
                                       <select
                                          aria-label={`Move ${card.name} to another team lead`}
                                          defaultValue=""
                                          onChange={(event) => {
                                             const target = targets.find((t) => String(t.leadUserId) === event.target.value);
                                             event.target.value = "";
                                             if (target) ask(card, target);
                                          }}
                                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-surface px-2 py-1 text-xs text-slate-600"
                                       >
                                          <option value="">Move to…</option>
                                          {targets.filter((t) => t.key !== column.key).map((t) => (
                                             <option key={t.key} value={t.leadUserId!}>{t.leadName}</option>
                                          ))}
                                       </select>
                                    )}
                                    {card.manageHref && <Link href={card.manageHref} className="shrink-0 text-xs font-medium text-primary hover:underline">Manage</Link>}
                                 </div>
                              ) : null}
                              {card.removable && <form action={removeProjectMemberAction} className="mt-3"><input type="hidden" name="assignmentId" value={card.assignmentId} /><input type="hidden" name="projectId" value={projectId} /><Button type="submit" variant="danger" size="sm">Remove now</Button></form>}
                           </li>
                        ))}
                        {column.cards.length === 0 && (
                           <li className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-400">
                              {column.leadUserId !== null && canMove ? "No one yet. Drop a person here." : "No one here."}
                           </li>
                        )}
                     </ul>
                  </section>
               );
            })}
         </div>
         {canMove && targets.length > 1 && <p className="mt-2 text-xs text-slate-400">Drag a person onto another team lead, or use the Move menu on their card.</p>}

         {pending && (
            <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Change team lead" data-testid="move-dialog">
               <form
                  action={(formData) => {
                     setPending(null);
                     return changeAction(formData);
                  }}
                  className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl">
                  <input type="hidden" name="projectId" value={projectId} />
                  <input type="hidden" name="assignmentId" value={pending.card.assignmentId} />
                  <input type="hidden" name="targetTeamLeadUserId" value={pending.target.leadUserId ?? ""} />
                  <p className="text-base font-semibold text-ink">Move {pending.card.name}?</p>
                  <p className="mt-1 text-sm text-slate-500">
                     New team lead: <strong className="text-ink">{pending.target.leadName}</strong>. Their history with the previous team lead is kept.
                  </p>
                  <label className="mt-4 block text-xs font-medium text-slate-600">
                     Effective from
                     <input type="date" name="effectiveDate" required defaultValue={today} className="mt-1 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm font-normal text-ink" />
                  </label>
                  <div className="mt-5 flex justify-end gap-2">
                     <Button type="button" variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
                     <Button type="submit" variant="primary">Move</Button>
                  </div>
               </form>
            </div>
         )}
      </>
   );
}
