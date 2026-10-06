"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import { AllocationBar, ProjectChips } from "@/components/AllocationBar";
import { projectColor } from "@/lib/allocationList";
import { previewAllocation, quickPercents, type PreviewChange, type PreviewItem } from "@/lib/allocationPreview";

type FormAction = (formData: FormData) => void | Promise<void>;

export interface PickerAssignment {
   id: number;
   projectId: number;
   projectName: string;
   allocationPercentage: number;
   canMove: boolean;
   canRelease: boolean;
   releaseMode: "schedule" | "change";
   moveMin: string;
   releaseMin: string;
   releaseDefault: string;
}

export interface PickerTarget {
   projectId: number;
   projectName: string;
   teamLeadUserId: number;
   teamLeadName: string;
}

interface Props {
   userId: number;
   userName: string;
   returnTo: string;
   today: string;
   freeAllocation: number;
   assignments: PickerAssignment[];
   targets: PickerTarget[];
   canAssign: boolean;
   actions: { move: FormAction; scheduleRelease: FormAction; changeRelease: FormAction; assign: FormAction };
   /** Set when arriving from a drag-and-drop: opens that form with the dropped-on project preselected. */
   initialMode?: Mode | null;
   initialProjectId?: number | null;
}

type Mode = "move" | "release" | "assign";

const inputClass = "rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm";
const fieldClass = "flex flex-col gap-1 text-xs font-medium text-slate-600";
const targetKey = (t: PickerTarget) => `${t.projectId}:${t.teamLeadUserId}`;

function OptionCard({ selected, onSelect, colorId, title, detail }: { selected: boolean; onSelect: () => void; colorId: number; title: string; detail?: string }) {
   return (
      <button
         type="button"
         aria-pressed={selected}
         onClick={onSelect}
         className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${selected ? "border-primary bg-primary-soft" : "border-slate-200 bg-surface hover:border-slate-300"}`}
      >
         <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: projectColor(colorId) }} aria-hidden />
         <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-ink">{title}</span>
            {detail && <span className="block truncate text-xs text-slate-500">{detail}</span>}
         </span>
      </button>
   );
}

/** One panel for everything: pick what to do, pick the project, and see the result before saving. */
export default function ActionPicker({ userId, userName, returnTo, today, freeAllocation, assignments, targets, canAssign, actions, initialMode = null, initialProjectId = null }: Props) {
   const [chosenMode, setMode] = useState<Mode | null>(initialMode);
   const [pickedId, setPickedId] = useState<number | null>(null);
   const [pickedTarget, setPickedTarget] = useState<string | null>(() => {
      const first = initialProjectId ? targets.find((t) => t.projectId === initialProjectId) : undefined;
      return first ? targetKey(first) : null;
   });
   const [percentRaw, setPercentRaw] = useState<number | null>(null);
   const firstName = userName.split(" ")[0];

   const modes: { key: Mode; label: string }[] = [];
   if (canAssign && targets.length > 0) modes.push({ key: "assign", label: assignments.length === 0 ? "Assign" : "Add to a project" });
   if (assignments.some((a) => a.canMove)) modes.push({ key: "move", label: "Move" });
   if (assignments.some((a) => a.canRelease)) modes.push({ key: "release", label: assignments.every((a) => a.releaseMode === "change" || !a.canRelease) ? "Change leave date" : "Release" });
   if (modes.length === 0) return null;
   const mode = modes.some((m) => m.key === chosenMode) ? chosenMode : null;

   const current: PreviewItem[] = assignments.map((a) => ({ projectId: a.projectId, name: a.projectName, percent: a.allocationPercentage }));
   const eligible = mode === "move" ? assignments.filter((a) => a.canMove) : mode === "release" ? assignments.filter((a) => a.canRelease) : [];
   const selected = eligible.find((a) => a.id === pickedId) ?? eligible[0];
   const targetList = mode === "move" ? targets.filter((t) => t.projectId !== selected?.projectId) : targets;
   const target = targetList.find((t) => targetKey(t) === pickedTarget) ?? null;

   const max = mode === "move" ? Math.max(5, selected?.allocationPercentage ?? 100) : 100;
   const fallback = mode === "move" ? max : freeAllocation > 0 ? Math.min(100, freeAllocation) : 100;
   const percent = Math.min(max, Math.max(5, percentRaw ?? fallback));

   let change: PreviewChange | null = null;
   if (mode === "assign" && target) change = { mode: "assign", projectId: target.projectId, name: target.projectName, percent };
   else if (mode === "move" && selected && target) change = { mode: "move", fromProjectId: selected.projectId, toProjectId: target.projectId, toName: target.projectName, percent };
   else if (mode === "release" && selected) change = { mode: "release", fromProjectId: selected.projectId };
   const after = previewAllocation(current, change, firstName);

   const hidden = (a: PickerAssignment) => (
      <>
         <input type="hidden" name="assignmentId" value={a.id} />
         <input type="hidden" name="projectId" value={a.projectId} />
         <input type="hidden" name="returnTo" value={returnTo} />
      </>
   );

   const sourcePicker = eligible.length > 1 && (
      <div>
         <p className="mb-1.5 text-xs font-medium text-slate-600">{mode === "move" ? "From which project" : "Which project"}</p>
         <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {eligible.map((a) => (
               <OptionCard key={a.id} selected={selected?.id === a.id} onSelect={() => { setPickedId(a.id); setPercentRaw(null); }} colorId={a.projectId} title={a.projectName} detail={`${a.allocationPercentage}% now`} />
            ))}
         </div>
      </div>
   );

   const targetPicker = (label: string) => (
      <div>
         <p className="mb-1.5 text-xs font-medium text-slate-600">{label}</p>
         <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="target-list">
            {targetList.map((t) => (
               <OptionCard key={targetKey(t)} selected={target ? targetKey(target) === targetKey(t) : false} onSelect={() => setPickedTarget(targetKey(t))} colorId={t.projectId} title={t.projectName} detail={`Team Lead ${t.teamLeadName}`} />
            ))}
         </div>
         {targetList.length === 0 && <p className="text-sm text-slate-500">No other project can take {firstName} right now.</p>}
      </div>
   );

   const slider = (label: string, name: string) => (
      <div>
         <div className="flex items-center justify-between">
            <label htmlFor="alloc-percent" className="text-xs font-medium text-slate-600">{label}</label>
            <span className="text-sm font-semibold text-ink" data-testid="percent-out">{percent}%</span>
         </div>
         <input id="alloc-percent" type="range" min={5} max={max} step={5} value={percent} onChange={(event) => setPercentRaw(Number(event.target.value))} className="mt-1 w-full accent-primary" />
         <input type="hidden" name={name} value={percent} />
         <div className="mt-1 flex flex-wrap gap-1.5">
            {quickPercents(max).map((value) => (
               <button key={value} type="button" onClick={() => setPercentRaw(value)} className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs text-slate-600 hover:bg-slate-50">
                  {value === max && mode === "move" ? `All (${value}%)` : `${value}%`}
               </button>
            ))}
         </div>
      </div>
   );

   const preview = (
      <div className="rounded-xl bg-slate-50 p-3" data-testid="after-preview">
         <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">After this change</span>
            <span className="font-semibold text-ink">{after.total}% allocated · {after.free}% free</span>
         </div>
         <div className="mt-2"><AllocationBar items={after.items} /></div>
         <div className="mt-2 flex flex-wrap gap-1.5"><ProjectChips items={after.items} /></div>
         {after.note && <p className={`mt-2 text-sm ${after.total > 100 ? "text-amber-700" : "text-slate-600"}`}>{after.note}</p>}
      </div>
   );

   const choose = (key: Mode) => {
      setMode(mode === key ? null : key);
      setPercentRaw(null);
   };

   return (
      <div>
         <div className="flex gap-1 border-b border-slate-200" role="tablist">
            {modes.map((m) => (
               <button
                  key={m.key}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.key}
                  onClick={() => choose(m.key)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm transition ${mode === m.key ? "border-primary font-medium text-ink" : "border-transparent text-slate-500 hover:text-ink"}`}
               >
                  {m.label}
               </button>
            ))}
         </div>

         {mode === "move" && selected && (
            <form key={`move-${selected.id}`} action={actions.move} className="mt-4 animate-pop-in space-y-4">
               {hidden(selected)}
               {sourcePicker}
               {targetPicker("Move to which project")}
               <input type="hidden" name="target" value={target ? targetKey(target) : ""} />
               {slider("How much to move", "allocationPercentage")}
               <label className={fieldClass}>
                  From
                  <input type="date" name="effectiveDate" required min={selected.moveMin} defaultValue={selected.moveMin} className={`${inputClass} w-44`} />
               </label>
               {preview}
               <div className="flex justify-end">
                  <Button type="submit" disabled={!target}>{percent === selected.allocationPercentage ? `Move ${firstName}` : `Move ${percent}%`}</Button>
               </div>
            </form>
         )}

         {mode === "release" && selected && (
            <form
               key={`release-${selected.id}`}
               action={selected.releaseMode === "schedule" ? actions.scheduleRelease : actions.changeRelease}
               className="mt-4 animate-pop-in space-y-4"
            >
               {hidden(selected)}
               {sourcePicker}
               <label className={fieldClass}>
                  Leaves on
                  <input type="date" name="plannedReleaseDate" required min={selected.releaseMin} defaultValue={selected.releaseDefault} className={`${inputClass} w-44`} />
               </label>
               {selected.releaseMode === "schedule" && preview}
               <div className="flex justify-end">
                  {selected.releaseMode === "schedule" ? (
                     <ConfirmSubmitButton variant="danger" confirmMessage={`Take ${userName} off ${selected.projectName}? They will be on the bench from that date.`}>
                        Release from {selected.projectName}
                     </ConfirmSubmitButton>
                  ) : (
                     <Button type="submit">Save date</Button>
                  )}
               </div>
            </form>
         )}

         {mode === "assign" && (
            <form action={actions.assign} className="mt-4 animate-pop-in space-y-4">
               <input type="hidden" name="userId" value={userId} />
               <input type="hidden" name="returnTo" value={returnTo} />
               {targetPicker("Assign to which project")}
               <input type="hidden" name="target" value={target ? targetKey(target) : ""} />
               {slider("How much of their time", "allocationPercentage")}
               <label className={fieldClass}>
                  From
                  <input type="date" name="startDate" required defaultValue={today} className={`${inputClass} w-44`} />
               </label>
               {preview}
               <div className="flex justify-end">
                  <Button type="submit" disabled={!target}>{`Assign ${percent}%`}</Button>
               </div>
            </form>
         )}
      </div>
   );
}
