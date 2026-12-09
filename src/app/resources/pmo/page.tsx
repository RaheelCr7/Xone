import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { canViewPmo, getPmoWorkspace } from "@/lib/resource/pmoWorkspace";
import { pmoPeriod } from "@/lib/pmoPlanning";
import PmoWorkspace from "@/components/PmoWorkspace";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import PageHeader from "@/components/screen/PageHeader";
import NoAccess from "@/components/NoAccess";

export default async function PmoPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
   const actor = await requireUser();
   if (!canViewPmo(actor)) return <NoAccess />;
   const params = await searchParams;
   let period;
   try { period = pmoPeriod(params.from, params.to); } catch (error) {
      return <div className="mx-auto max-w-6xl px-6 py-8"><PageHeader title="PMO workspace" subtitle="Choose a valid reporting period." /><p role="alert" className="mt-4 text-rose-700">{error instanceof Error ? error.message : "Invalid date range."}</p><Link href="/resources/pmo" className="mt-4 inline-block text-primary">Reset reporting period</Link></div>;
   }
   const data = await getPmoWorkspace(actor, period);
   return <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-8 sm:px-6">
      <ResourceWorkspace user={actor} active="pmo" />
      <div className="flex flex-wrap items-start justify-between gap-4"><PageHeader title="PMO workspace" subtitle="People, projects, shared capacity, leave impact, and delivery risks in one place." /><div className="flex gap-4 text-sm font-semibold text-primary"><Link href="/resources/timeline">Assignment timeline</Link><Link href="/leave">Add my leave</Link></div></div>
      <form className="flex flex-wrap items-end gap-3 rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)]"><label className="text-xs text-slate-500">Period from<input type="date" name="from" defaultValue={period.from} required className="mt-1 block rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink" /></label><label className="text-xs text-slate-500">Through<input type="date" name="to" defaultValue={period.to} required className="mt-1 block rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink" /></label><button className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white">Apply period</button><span className="pb-2 text-xs text-slate-500">Up to six months · all figures follow this period</span></form>
      <PmoWorkspace key={`${period.from}-${period.to}`} data={data} />
   </div>;
}
