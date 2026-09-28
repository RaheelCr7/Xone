import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import SubmitButton from "@/components/ui/SubmitButton";
import { getProjectReadiness } from "@/lib/project/readiness";
import { canViewReadiness } from "@/lib/project/readinessAccess";
import { backfillTeamLeadsAction } from "./actions";
import NoAccess from "@/components/NoAccess";

const ISSUE_LABEL = { MISSING_TEAM_LEAD: "No responsible Team Lead", TEAM_LEAD_INACTIVE: "Team Lead is inactive", TEAM_LEAD_NOT_ON_PROJECT: "Team Lead no longer leads this project" } as const;

export default async function ProjectReadinessPage({ searchParams }: { searchParams: Promise<{ project?: string; error?: string; done?: string; skipped?: string; failed?: string }> }) {
   const user = await requireUser();
   if (!canViewReadiness(user)) return <NoAccess />;
   const canEdit = hasCapability(user, "canEditAssignment");
   const sp = await searchParams;
   const filterId = Number(sp.project) > 0 ? Number(sp.project) : undefined;
   const all = await getProjectReadiness();
   const rows = filterId ? all.filter((row) => row.projectId === filterId) : all;
   const blocked = all.filter((row) => row.state === "BLOCKED").length;
   const readyWithGaps = all.filter((row) => row.state === "READY_WITH_GAPS").length;
   const STATE_BADGE = { READY: "success", READY_WITH_GAPS: "warning", BLOCKED: "danger" } as const;
   const STATE_LABEL = { READY: "READY", READY_WITH_GAPS: "READY (GAPS)", BLOCKED: "BLOCKED" } as const;
   const returnTo = filterId ? `/admin/project-readiness?project=${filterId}` : "/admin/project-readiness";

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Project Leadership Readiness</h1>
         <p className="mt-1 text-sm text-slate-500">A project is ready when it has a Development Manager, one to five Team Leads, and every current or future assignment has a valid responsible Team Lead. Nothing is filled in automatically.</p>

         {sp.error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" data-testid="readiness-error">{sp.error}</div>}
         {sp.done && <div role="status" className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="readiness-done">Responsible Team Lead set on {sp.done} assignment{sp.done === "1" ? "" : "s"}.{sp.skipped ? ` ${sp.skipped} skipped: no Team Lead chosen.` : ""}</div>}
         {sp.failed && <div role="alert" className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="readiness-failed">Some assignments were not changed: {sp.failed}</div>}

         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card><p className="text-sm text-slate-500">Projects</p><p className="mt-1 text-xl font-bold text-[#16213e]" data-testid="readiness-total">{all.length}</p></Card>
            <Card><p className="text-sm text-slate-500">Ready</p><p className="mt-1 text-xl font-bold text-emerald-600" data-testid="readiness-ready">{all.length - blocked - readyWithGaps}</p></Card>
            <Card><p className="text-sm text-slate-500">Ready (gaps)</p><p className="mt-1 text-xl font-bold text-amber-600" data-testid="readiness-gaps">{readyWithGaps}</p></Card>
            <Card><p className="text-sm text-slate-500">Blocked</p><p className="mt-1 text-xl font-bold text-rose-600" data-testid="readiness-blocked">{blocked}</p></Card>
         </div>

         <form className="mt-6 flex flex-wrap items-end gap-3" data-testid="readiness-filter">
            <label className="text-sm text-slate-600">Project
               <select name="project" defaultValue={sp.project ?? ""} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">
                  <option value="">All projects</option>
                  {all.map((row) => <option key={row.projectId} value={row.projectId}>{row.name}</option>)}
               </select>
            </label>
            <Button type="submit" variant="secondary">Filter</Button>
         </form>

         {all.length === 0 && <Card className="mt-6"><p className="text-sm text-slate-500" data-testid="readiness-empty">There are no active projects yet. Create a project first, then set its Development Manager and Team Leads.</p></Card>}

         {rows.map((row) => (
            <Card key={row.projectId} className="mt-6 p-0">
               <div className="px-5 pt-4" data-testid={`readiness-project-${row.projectCode}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                     <div>
                        <Link href={`/admin/projects/${row.projectId}`} className="text-lg font-semibold text-sky-700 hover:text-sky-900">{row.name}</Link>
                        <p className="text-xs text-slate-400"><span className="font-mono">{row.projectCode}</span> &middot; {row.status.replace(/_/g, " ").toLowerCase()}</p>
                     </div>
                     <Badge variant={STATE_BADGE[row.state]}>{STATE_LABEL[row.state]}</Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">Development Manager: <strong>{row.developmentManager?.fullName ?? "not set"}</strong> &middot; Team Leads ({row.teamLeads.length}): <strong>{row.teamLeads.map((lead) => lead.fullName).join(", ") || "none"}</strong></p>
                  {row.blockers.length > 0 && (
                     <ul className={`mt-2 list-disc pl-5 text-sm ${row.state === "READY_WITH_GAPS" ? "text-amber-700" : "text-rose-700"}`} data-testid="readiness-blockers">
                        {row.blockers.map((blocker) => <li key={blocker.code}>{blocker.message}{blocker.hasFallback ? " (covered by fallback authority for now)" : ""}</li>)}
                     </ul>
                  )}
               </div>
               {row.problemAssignments.length > 0 && (
                  <form action={backfillTeamLeadsAction} className="mt-3 overflow-x-auto">
                     <input type="hidden" name="returnTo" value={returnTo} />
                     <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                           <tr>{canEdit && <th className="px-5 py-3">Select</th>}<th className="px-5 py-3">Resource</th><th className="px-5 py-3">Allocation</th><th className="px-5 py-3">Window</th><th className="px-5 py-3">Issue</th><th className="px-5 py-3">Responsible Team Lead</th></tr>
                        </thead>
                        <tbody>
                           {row.problemAssignments.map((assignment) => (
                              <tr key={assignment.assignmentId} className="border-b border-slate-50 last:border-0" data-testid={`readiness-assignment-${assignment.assignmentId}`}>
                                 {canEdit && <td className="px-5 py-3">{assignment.issue === "MISSING_TEAM_LEAD" && <input type="checkbox" name="assignmentId" value={assignment.assignmentId} aria-label={`Select ${assignment.fullName}`} />}</td>}
                                 <td className="px-5 py-3 font-medium text-[#16213e]">{assignment.fullName}</td>
                                 <td className="px-5 py-3">{assignment.allocationPercentage}%</td>
                                 <td className="px-5 py-3 text-slate-500">{assignment.startDate.toLocaleDateString()} → {assignment.plannedReleaseDate ? assignment.plannedReleaseDate.toLocaleDateString() : "open"}{assignment.isFuture ? " (future)" : ""}</td>
                                 <td className="px-5 py-3 text-slate-600">{ISSUE_LABEL[assignment.issue]}{assignment.currentTeamLead ? ` (${assignment.currentTeamLead})` : ""}</td>
                                 <td className="px-5 py-3">
                                    {assignment.issue === "MISSING_TEAM_LEAD" ? (canEdit ? (
                                       row.teamLeads.length > 0 ? (
                                          <select name={`lead-${assignment.assignmentId}`} defaultValue="" className="rounded-lg border border-slate-200 px-2 py-1 text-sm" aria-label={`Team Lead for ${assignment.fullName}`}>
                                             <option value="">Choose Team Lead…</option>
                                             {row.teamLeads.map((lead) => <option key={lead.userId} value={lead.userId}>{lead.fullName}</option>)}
                                          </select>
                                       ) : <span className="text-xs text-slate-400">Add a Team Lead to the project first</span>
                                    ) : <span className="text-xs text-slate-400">Needs a Team Lead</span>) : (
                                       <Link href={`/admin/projects/${row.projectId}`} className="text-xs font-medium text-sky-700">Change Team Lead on the project</Link>
                                    )}
                                 </td>
                              </tr>
                           ))}
                        </tbody>
                     </table>
                     {canEdit && row.problemAssignments.some((a) => a.issue === "MISSING_TEAM_LEAD") && row.teamLeads.length > 0 && (
                        <div className="px-5 py-4"><SubmitButton data-testid={`backfill-${row.projectCode}`} pendingLabel="Applying…">Apply to selected assignments</SubmitButton></div>
                     )}
                  </form>
               )}
               {row.problemAssignments.length === 0 && <div className="pb-4" />}
            </Card>
         ))}
      </div>
   );
}
