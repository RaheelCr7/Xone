import { removeProjectMemberAction, scheduleReleaseAction, changeReleaseAction } from "@/app/admin/projects/[projectId]/actions";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import Button from "@/components/ui/Button";
import { addCalendarDays, formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";

/** Visible beside an assignment, using the existing permission-checked resource actions. */
export default function ProjectMemberRemoval({ assignmentId, projectId, projectName, userName, returnTo, upcoming = false, scheduled = false }: {
   assignmentId: number; projectId: number; projectName: string; userName: string; returnTo?: string; upcoming?: boolean; scheduled?: boolean;
}) {
   const tomorrow = formatCalendarDay(addCalendarDays(localCalendarDay(), 1));
   const hidden = <><input type="hidden" name="assignmentId" value={assignmentId} /><input type="hidden" name="projectId" value={projectId} />{returnTo && <input type="hidden" name="returnTo" value={returnTo} />}</>;
   if (upcoming) return <details className="rounded-xl border border-slate-200 bg-surface p-3 text-sm">
      <summary className="cursor-pointer font-semibold text-rose-700">Cancel booking</summary>
      <p className="mt-2 text-xs text-slate-500">Cancel this future assignment. The person and assignment history are kept.</p>
      <form action={removeProjectMemberAction} className="mt-3">{hidden}<ConfirmSubmitButton variant="danger" size="sm" confirmMessage={`Cancel the booking for ${userName} on ${projectName}? Assignment history will be kept.`}>Cancel this booking</ConfirmSubmitButton></form>
   </details>;
   return <div className="rounded-xl border border-slate-200 bg-surface p-3 text-sm">
      <form action={removeProjectMemberAction}>{hidden}<Button type="submit" variant="danger" size="sm">Remove now</Button></form>
      <p className="mt-2 text-xs text-slate-500">Ends this assignment immediately. They move to the bench if no other current projects remain. History is kept.</p>
      <details className="mt-3 border-t border-slate-100 pt-3"><summary className="cursor-pointer text-xs font-medium text-slate-600">Schedule removal for later</summary><form action={scheduled ? changeReleaseAction : scheduleReleaseAction} className="mt-3 flex flex-wrap items-end gap-2">{hidden}<label className="text-xs text-slate-600">Remove starting on<input type="date" name="plannedReleaseDate" required min={tomorrow} defaultValue={tomorrow} className="mt-1 block rounded-lg border border-slate-200 px-2 py-1.5 text-sm" /></label><Button type="submit" size="sm" variant="secondary">Schedule removal</Button></form></details>
   </div>;
}
