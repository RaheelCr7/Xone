import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { readAllocationConfirmation } from "@/lib/allocationConfirmation";
import { assignResourceAction, confirmRevisionAction } from "@/app/admin/projects/[projectId]/actions";

export type ResourceFeedbackParams = {
   error?: string; moved?: string; assigned?: string; updated?: string; tlChanged?: string;
   releaseScheduled?: string; releaseCancelled?: string; releaseChanged?: string; leaveNote?: string;
   confirmAllocation?: string; confirmMove?: string; confirmProjectId?: string; reconfirm?: string; confirmationToken?: string;
};

const SUCCESS_BANNERS: [keyof ResourceFeedbackParams, string][] = [
   ["assigned", "Done — they have been assigned to the project."],
   ["moved", "Move saved. They stay on the current project until the chosen date, then start on the new one."],
   ["tlChanged", "Team Lead change saved."],
   ["releaseScheduled", "Release saved. If it is dated today, they are on the bench now."],
   ["releaseChanged", "Leave date updated."],
   ["releaseCancelled", "Done — they stay on the project."],
   ["updated", "Changes saved."],
];

interface Props {
   sp: ResourceFeedbackParams;
   userName: string;
   returnTo: string;
   actorId: number;
   canAssign: boolean;
   canConfirmMove: boolean;
   showError?: boolean;
}

/** Result banners and the over-allocation confirmation for the move / release / assign actions. */
export default function ResourceFeedback({ sp, userName, returnTo, actorId, canAssign, canConfirmMove, showError = true }: Props) {
   const confirmation = sp.confirmationToken && (sp.confirmMove || sp.confirmAllocation) ? readAllocationConfirmation(sp.confirmationToken) : null;
   const confirmMove = Boolean(sp.confirmMove && confirmation?.kind === "MOVE" && confirmation.actorId === actorId && canConfirmMove);
   const confirmAssign = Boolean(sp.confirmAllocation && confirmation?.kind === "CREATE" && confirmation.actorId === actorId && canAssign);

   return (
      <>
         {showError && sp.error && <div role="alert" className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{sp.error}</div>}
         {SUCCESS_BANNERS.filter(([key]) => sp[key]).map(([key, text]) => (
            <div key={key} role="status" className="mb-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{text}</div>
         ))}
         {sp.assigned && sp.leaveNote && <div role="status" className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Heads up: approved leave during the assignment window ({sp.leaveNote.slice(0, 300)}). The assignment was created as requested.</div>}
         {confirmation && (confirmMove || confirmAssign) && (
            <Card className="mb-4 border border-amber-200 bg-amber-50">
               <p className="text-sm font-semibold text-amber-900">{sp.reconfirm === "1" ? "Allocation changed — please confirm again" : "This will over-allocate them"}</p>
               <p className="mt-1 text-sm text-amber-800">This would take {userName} to {confirmation.maximumAllocation}% total allocation. You can go ahead anyway, or leave this page to cancel.</p>
               <form action={confirmMove ? confirmRevisionAction : assignResourceAction} className="mt-3">
                  <input type="hidden" name="projectId" value={Number(sp.confirmProjectId)} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <input type="hidden" name="confirmationToken" value={sp.confirmationToken} />
                  {confirmAssign && <input type="hidden" name="confirmed" value="true" />}
                  <Button type="submit" variant="secondary">Confirm at {confirmation.maximumAllocation}%</Button>
               </form>
            </Card>
         )}
      </>
   );
}
