import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getPmoProjectTracking } from "@/lib/project/pmoTracking";
import { formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";
import NoAccess from "@/components/NoAccess";
import Card from "@/components/ui/Card";
import SubmitButton from "@/components/ui/SubmitButton";
import { saveMilestoneAction, saveRiskAction } from "./actions";

const field = "w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink disabled:opacity-70";
const milestoneStates = ["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
const riskStates = ["OPEN", "MITIGATED", "CLOSED"];

export default async function PmoProjectPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
   const actor = await requireUser();
   const { projectId } = await params;
   const sp = await searchParams;
   let project;
   try { project = await getPmoProjectTracking(actor, Number(projectId)); } catch (error) {
      if (error instanceof Error && /access to this project/.test(error.message)) return <NoAccess />;
      throw error;
   }
   if (!project) return <NoAccess />;
   const canEdit = hasCapability(actor, "canEditProjects");
   const today = formatCalendarDay(localCalendarDay());
   const milestoneForm = (item?: (typeof project.milestones)[number]) => <form action={saveMilestoneAction} className="space-y-3">
      <input type="hidden" name="projectId" value={project.id} /><input type="hidden" name="id" value={item?.id ?? ""} />
      <label className="block text-xs text-slate-500">Milestone title<input name="title" required maxLength={200} defaultValue={item?.title ?? ""} disabled={!canEdit} className={`${field} mt-1`} /></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-500">Due date<input name="dueDate" type="date" required defaultValue={item ? formatCalendarDay(item.dueDate) : today} disabled={!canEdit} className={`${field} mt-1`} /></label><label className="text-xs text-slate-500">Status<select name="status" defaultValue={item?.status ?? "PLANNED"} disabled={!canEdit} className={`${field} mt-1`}>{milestoneStates.map((status) => <option key={status}>{status}</option>)}</select></label></div>
      {canEdit && <SubmitButton pendingLabel="Saving…">{item ? "Save milestone" : "Add milestone"}</SubmitButton>}
   </form>;
   const riskForm = (item?: (typeof project.risks)[number]) => <form action={saveRiskAction} className="space-y-3">
      <input type="hidden" name="projectId" value={project.id} /><input type="hidden" name="id" value={item?.id ?? ""} />
      <label className="block text-xs text-slate-500">Risk title<input name="title" required maxLength={200} defaultValue={item?.title ?? ""} disabled={!canEdit} className={`${field} mt-1`} /></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-500">Severity<select name="severity" defaultValue={item?.severity ?? "MEDIUM"} disabled={!canEdit} className={`${field} mt-1`}>{["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((severity) => <option key={severity}>{severity}</option>)}</select></label><label className="text-xs text-slate-500">Status<select name="status" defaultValue={item?.status ?? "OPEN"} disabled={!canEdit} className={`${field} mt-1`}>{riskStates.map((status) => <option key={status}>{status}</option>)}</select></label></div>
      <label className="block text-xs text-slate-500">Mitigation / response<textarea name="mitigation" maxLength={4000} rows={3} defaultValue={item?.mitigation ?? ""} disabled={!canEdit} className={`${field} mt-1`} /></label>
      {canEdit && <SubmitButton pendingLabel="Saving…">{item ? "Save risk" : "Add risk"}</SubmitButton>}
   </form>;
   return <div className="mx-auto max-w-6xl space-y-5 px-6 py-8">
      <Link href="/resources/pmo" className="text-sm font-semibold text-primary">← PMO workspace</Link>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-bold text-ink">{project.name}</h1><p className="mt-1 text-sm text-slate-500">{project.projectCode} · {project.status}</p></div>{hasCapability(actor, "canViewProjects") && <Link href={`/admin/projects/${project.id}`} className="text-sm font-semibold text-primary">Project staffing and leadership →</Link>}</div>
      {sp.error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{sp.error}</p>}{sp.saved && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">Changes saved.</p>}
      <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-4"><h2 className="text-xl font-semibold text-ink">Milestones</h2>{project.milestones.map((item) => <Card key={item.id}>{!["COMPLETED", "CANCELLED"].includes(item.status) && formatCalendarDay(item.dueDate) < today && <p className="mb-3 text-xs font-semibold text-rose-700">Overdue milestone</p>}{milestoneForm(item)}</Card>)}{!project.milestones.length && <p className="text-sm text-slate-500">No milestones have been added.</p>}{canEdit && <Card><h3 className="mb-3 font-semibold text-ink">New milestone</h3>{milestoneForm()}</Card>}</div>
      <div className="space-y-4"><h2 className="text-xl font-semibold text-ink">Risk register</h2>{project.risks.map((item) => <Card key={item.id}>{riskForm(item)}</Card>)}{!project.risks.length && <p className="text-sm text-slate-500">No risks have been added.</p>}{canEdit && <Card><h3 className="mb-3 font-semibold text-ink">New risk</h3>{riskForm()}</Card>}</div></div>
   </div>;
}
