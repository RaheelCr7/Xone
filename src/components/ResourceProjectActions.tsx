import Button from "@/components/ui/Button";
import NavIcon from "@/components/NavIcon";
import type { ManageAssignment, ResourceManageContext } from "@/lib/resourceManage";
import { changeStartDateAction, removeProjectMemberAction, scheduleReleaseAction, changeReleaseAction, moveResourceAction, cancelTransferAction, cancelReleaseAction } from "@/app/admin/projects/[projectId]/actions";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const nextDay = (date: Date) => iso(new Date(date.getTime() + 86_400_000));
const summaryClass = "inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary [&::-webkit-details-marker]:hidden";
const inputClass = "rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm";

/** Actions belong to the booking row, including leadership capacity bookings. */
export default function ResourceProjectActions({ assignment: a, targets, returnTo, canRelease, canMove, canEditStart = false, initialMove = false, initialProjectId }: {
   assignment: ManageAssignment;
   targets: ResourceManageContext["targets"];
   returnTo: string;
   canRelease: boolean;
   canMove: boolean;
   canEditStart?: boolean;
   initialMove?: boolean;
   initialProjectId?: number | null;
}) {
   const today = iso(new Date());
   const earliest = nextDay(a.startDate);
   const moveMin = earliest > today ? earliest : today;
   const targetList = targets.filter(t => t.projectId !== a.projectId);
   const hidden = <><input type="hidden" name="assignmentId" value={a.id} /><input type="hidden" name="projectId" value={a.projectId} /><input type="hidden" name="returnTo" value={returnTo} /></>;
   const startMin = a.projectStartDate && iso(a.projectStartDate) > today ? iso(a.projectStartDate) : today;
   const startLimits = [a.projectEndDate ? iso(a.projectEndDate) : null, a.plannedReleaseDate ? iso(new Date(a.plannedReleaseDate.getTime() - 86_400_000)) : null].filter((date): date is string => !!date).sort();
   if (!canRelease && !canMove && !canEditStart) return null;
   if (a.pendingSuccessor) return <div className="flex w-full flex-wrap items-center justify-end gap-2 pt-2 text-xs text-slate-500">
      Moving to {a.pendingSuccessor.projectName} on {iso(a.pendingSuccessor.startDate)}
      {canRelease && <form action={cancelTransferAction}>{hidden}<Button type="submit" size="sm" variant="secondary">Cancel move</Button></form>}
   </div>;
   return <div className="flex w-full flex-wrap items-start justify-end gap-2 pt-2" data-testid="project-row-actions">
      {canEditStart && a.startDate > new Date() && !a.predecessorAssignmentId && <details className="max-w-full">
         <summary className={summaryClass}><NavIcon id="calendar" className="h-4 w-4" />Change start date</summary>
         <form action={changeStartDateAction} className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            {hidden}
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">Start date<input type="date" name="startDate" required min={startMin} max={startLimits[0]} defaultValue={iso(a.startDate)} className={inputClass} /></label>
            <Button type="submit" size="sm">Save start date</Button>
         </form>
      </details>}
      {canRelease && <form action={removeProjectMemberAction}>{hidden}<button type="submit" className={`${summaryClass} text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700`} aria-label={`Remove from ${a.projectName}`}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M6 18L18 6" /></svg>Remove</button></form>}
      {canRelease && <details className="group max-w-full">
         <summary className={summaryClass}><NavIcon id="calendar" className="h-4 w-4" />Change release date</summary>
         <form action={a.status === "RELEASE_SCHEDULED" ? changeReleaseAction : scheduleReleaseAction} className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            {hidden}
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">No longer assigned from<input type="date" name="plannedReleaseDate" required min={earliest} max={a.projectEndDate ? iso(a.projectEndDate) : undefined} defaultValue={a.releaseDate ? iso(a.releaseDate) : moveMin} className={inputClass} /></label>
            {a.isLeadershipBooking && <p className="max-w-xs text-xs text-slate-500">Their leadership role ends on this date. Assign a replacement in project leadership if needed.</p>}
            <Button type="submit" size="sm">Save date</Button>
         </form>
      </details>}
      {canMove && <details className="max-w-full" open={initialMove || undefined}>
         <summary className={summaryClass}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4" /></svg>Move</summary>
         <form action={moveResourceAction} className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            {hidden}<input type="hidden" name="allocationPercentage" value="100" />
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">Move to project<select name="target" required defaultValue={targetList.find(t => t.projectId === initialProjectId) ? `${initialProjectId}:${targetList.find(t => t.projectId === initialProjectId)!.teamLeadUserId}` : ""} className={`${inputClass} max-w-full`}><option value="" disabled>Select project and team lead</option>{targetList.map(t => <option key={`${t.projectId}:${t.teamLeadUserId}`} value={`${t.projectId}:${t.teamLeadUserId}`}>{t.projectName} · {t.teamLeadName}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">Move from<input type="date" name="effectiveDate" required min={moveMin} max={a.projectEndDate ? nextDay(a.projectEndDate) : undefined} defaultValue={moveMin} className={inputClass} /></label>
            {a.isLeadershipBooking && <p className="max-w-xs text-xs text-slate-500">Ends leadership on this project and joins the selected team as a resource. Set leadership roles on the destination project separately.</p>}
            {targetList.length === 0 && <p className="max-w-xs text-xs text-slate-500">No other project has a development manager and team lead yet.</p>}
            <Button type="submit" size="sm" disabled={targetList.length === 0}>Move to project</Button>
         </form>
      </details>}
      {canRelease && a.status === "RELEASE_SCHEDULED" && <form action={cancelReleaseAction}>{hidden}<Button type="submit" size="sm" variant="secondary">Keep on project</Button></form>}
   </div>;
}
