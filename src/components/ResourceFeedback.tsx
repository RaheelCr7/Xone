export type ResourceFeedbackParams = {
   error?: string; moved?: string; assigned?: string; updated?: string; tlChanged?: string; removed?: string;
   releaseScheduled?: string; releaseCancelled?: string; releaseChanged?: string; leaveNote?: string;
   confirmAllocation?: string; confirmMove?: string; confirmProjectId?: string; reconfirm?: string; confirmationToken?: string;
};

const SUCCESS_BANNERS: [keyof ResourceFeedbackParams, string][] = [
   ["removed", "Assignment removed. The person stays in the organisation and their assignment history is kept."],
   ["assigned", "Done — they have been assigned to the project."],
   ["moved", "Move saved. They stay on the current project until the chosen date, then start on the new one."],
   ["tlChanged", "Team Lead change saved."],
   ["releaseScheduled", "Removal date saved. Other project assignments are unchanged."],
   ["releaseChanged", "Removal date updated."],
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

/** Result banners for resource actions. Capacity violations are blocking errors. */
export default function ResourceFeedback({ sp, showError = true }: Props) {
   return (
      <>
         {showError && sp.error && <div role="alert" className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{sp.error}</div>}
         {SUCCESS_BANNERS.filter(([key]) => sp[key]).map(([key, text]) => (
            <div key={key} role="status" className="mb-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{text}</div>
         ))}
         {sp.assigned && sp.leaveNote && <div role="status" className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Heads up: approved leave during the assignment window ({sp.leaveNote.slice(0, 300)}). The assignment was created as requested.</div>}
      </>
   );
}
