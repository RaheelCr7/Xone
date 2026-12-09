"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ActiveFilters from "@/components/screen/ActiveFilters";
interface Tab { key: string; filters: boolean; departments: boolean }
export default function ResourceWorkspaceBar({ tabs, active, departments }: { tabs: Tab[]; active: string; departments: { id: number; name: string }[] }) {
   const router = useRouter(), pathname = usePathname(), params = useSearchParams();
   const department = params.get("department") ?? "";
   const current = tabs.find((tab) => tab.key === active);
   if (!current?.filters || !current.departments) return null;
   function select(value: string) {
      const next = new URLSearchParams(params.toString());
      next.delete("unit");
      if (value) next.set("department", value); else next.delete("department");
      router.push(next.size ? `${pathname}?${next}` : pathname);
   }
   const name = departments.find((d) => String(d.id) === department)?.name;
   return <div className="mb-5 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]" data-testid="resource-workspace"><label className="flex flex-wrap items-center gap-2 text-sm text-slate-500">Department<select aria-label="Department" value={department} onChange={(event) => select(event.target.value)} className="rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink"><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label><ActiveFilters filters={department ? [{ key: "department", label: `Department: ${name ?? department}` }] : []} onRemove={() => select("")} onClearAll={() => select("")} /></div>;
}
