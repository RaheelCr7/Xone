import { projectFill } from "@/lib/project/colors";
import { DAY_MS } from "@/lib/dates";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import ActionPicker, { type PickerAssignment } from "@/components/ActionPicker";
import type { ResourceManageContext } from "@/lib/resourceManage";
import {
   assignResourceAction,
   cancelReleaseAction,
   cancelTransferAction,
   changeReleaseAction,
   moveResourceAction,
   scheduleReleaseAction,
} from "@/app/admin/projects/[projectId]/actions";

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (iso: string, days: number) => dateOnly(new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS));
const maxDate = (a: string, b: string) => (a > b ? a : b);
const niceDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

interface Props {
   userId: number;
   userName: string;
   returnTo?: string;
   context: ResourceManageContext;
   canAssign: boolean;
   canRelease: boolean;
   canMove: boolean;
   initialMode?: "move" | "assign" | null;
   initialProjectId?: number | null;
}

/** Where a person is now, plus one control to move, release or assign them. */
export default function ResourceActions({ userId, userName, returnTo = `/resources/${userId}`, context, canAssign, canRelease, canMove, initialMode, initialProjectId }: Props) {
   const today = dateOnly(new Date());
   const allocated = context.assignments.reduce((sum, a) => sum + a.allocationPercentage, 0);
   const moveCandidates = (projectId: number) => context.targets.some((t) => t.projectId !== projectId);

   const pickerAssignments: PickerAssignment[] = context.assignments.map((a) => {
      const earliest = addDays(dateOnly(a.startDate), 1);
      return {
         id: a.id,
         projectId: a.projectId,
         projectName: a.projectName,
         allocationPercentage: a.allocationPercentage,
         canMove: canMove && !a.pendingSuccessor && moveCandidates(a.projectId),
         canRelease: canRelease && !a.pendingSuccessor,
         releaseMode: a.status === "ACTIVE" ? "schedule" : "change",
         moveMin: maxDate(earliest, today),
         releaseMin: earliest,
         releaseDefault: a.plannedReleaseDate ? dateOnly(a.plannedReleaseDate) : maxDate(earliest, today),
      };
   });

   const hidden = (assignmentId: number, projectId: number) => (
      <>
         <input type="hidden" name="assignmentId" value={assignmentId} />
         <input type="hidden" name="projectId" value={projectId} />
         <input type="hidden" name="returnTo" value={returnTo} />
      </>
   );

   return (
      <Card className="mt-6">
         <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Change allocation for {userName}</h2>
            {context.assignments.length === 0 ? (
               <Badge variant="neutral">On the bench</Badge>
            ) : (
               <Badge variant={allocated > 100 ? "warning" : "success"}>{allocated}% allocated</Badge>
            )}
         </div>

         {context.assignments.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100 text-sm" data-testid="manage-assignments">
               {context.assignments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                     <span>
                        <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: projectFill(a.projectId) }} aria-hidden />
                        <span className="font-medium text-ink">{a.projectName}</span>
                        <span className="text-slate-500"> &middot; {a.allocationPercentage}% &middot; Team Lead {a.teamLeadName ?? "—"}</span>
                     </span>
                     <span className="flex flex-wrap items-center gap-2">
                        {a.pendingSuccessor && (
                           <>
                              <Badge variant="neutral">Moving to {a.pendingSuccessor.projectName} on {niceDate(a.pendingSuccessor.startDate)}</Badge>
                              {canRelease && (
                                 <form action={cancelTransferAction}>
                                    {hidden(a.id, a.projectId)}
                                    <Button type="submit" variant="secondary" size="sm">Cancel move</Button>
                                 </form>
                              )}
                           </>
                        )}
                        {a.status === "RELEASE_SCHEDULED" && !a.pendingSuccessor && (
                           <>
                              <Badge variant="warning">Leaving {a.plannedReleaseDate ? niceDate(a.plannedReleaseDate) : "soon"}</Badge>
                              {canRelease && (
                                 <form action={cancelReleaseAction}>
                                    {hidden(a.id, a.projectId)}
                                    <Button type="submit" variant="secondary" size="sm">Keep on project</Button>
                                 </form>
                              )}
                           </>
                        )}
                     </span>
                  </li>
               ))}
            </ul>
         )}

         <div className="mt-3" data-testid="assign-form">
            <ActionPicker
               userId={userId}
               userName={userName}
               returnTo={returnTo}
               today={today}
               freeAllocation={Math.max(0, 100 - allocated)}
               assignments={pickerAssignments}
               targets={context.targets}
               canAssign={canAssign}
               initialMode={initialMode}
               initialProjectId={initialProjectId}
               actions={{
                  move: moveResourceAction,
                  scheduleRelease: scheduleReleaseAction,
                  changeRelease: changeReleaseAction,
                  assign: assignResourceAction,
               }}
            />
         </div>
      </Card>
   );
}
