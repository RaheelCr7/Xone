"use client";
import { useState } from "react";
import { CAPABILITY_AREAS } from "@/lib/capabilityCatalog";
import { SCORING_ENABLED, isScoringCapability } from "@/lib/features";
import type { AdminCapability } from "@/lib/capabilities";

export default function StaffRolePermissions({ enabled = [] }: { enabled?: AdminCapability[] }) {
   const [query, setQuery] = useState("");
   const [visibility, setVisibility] = useState(enabled.includes("canViewAllResources") ? "all" : enabled.includes("canViewResources") ? "projects" : "self");
   const [departmentVisibility, setDepartmentVisibility] = useState(enabled.includes("canViewAllDepartments") ? "all" : enabled.includes("canViewDepartments") ? "own" : "none");
   return <section aria-label="Employee role permissions" className="rounded-2xl border border-slate-200 p-4">
      <input type="hidden" name="permissionsIncluded" value="on" />
      <h2 className="font-semibold text-ink">Permissions</h2>
      <p className="mt-1 text-sm text-slate-500">Everyone with this employee role receives these permissions, regardless of department.</p>
      <fieldset className="mt-4 rounded-xl border border-slate-200 p-3">
         <legend className="px-1 text-sm font-semibold text-ink">Resource visibility</legend>
         <p className="mb-3 text-xs text-slate-500">Choose which people employees with this role can see in resource pages, timelines and resource queries.</p>
         <div className="grid gap-2 sm:grid-cols-3">{[
            { value: "self", title: "Personal access only", help: "Their own allocation and resource profile." },
            { value: "projects", title: "Assigned projects only", help: "Resources and leadership on projects they are assigned to, lead or manage. Other departments and reporting lines do not widen access." },
            { value: "all", title: "All resources", help: "Every active resource across the organisation. Explicit employee project restrictions still apply." },
         ].map(option => <label key={option.value} className={`cursor-pointer rounded-xl border p-3 ${visibility === option.value ? "border-primary bg-primary-soft" : "border-slate-200"}`}>
            <span className="flex items-center gap-2"><input type="radio" name="resourceVisibility" value={option.value} checked={visibility === option.value} onChange={() => setVisibility(option.value)} className="accent-primary" /><span className="text-sm font-semibold text-ink">{option.title}</span></span><span className="mt-2 block text-xs text-slate-500">{option.help}</span>
         </label>)}</div>
      </fieldset>
      <fieldset className="mt-4 rounded-xl border border-slate-200 p-3">
         <legend className="px-1 text-sm font-semibold text-ink">Department visibility</legend>
         <p className="mb-3 text-xs text-slate-500">Control which department pages, people and project lists this role can open. Editing still requires Manage departments.</p>
         <div className="grid gap-2 sm:grid-cols-3">{[
            { value: "none", title: "No department access", help: "Department pages are hidden." },
            { value: "own", title: "Own department only", help: "Employees can open only the department they belong to." },
            { value: "all", title: "All departments", help: "Employees can open every department across the organisation." },
         ].map(option => <label key={option.value} className={`cursor-pointer rounded-xl border p-3 ${departmentVisibility === option.value ? "border-primary bg-primary-soft" : "border-slate-200"}`}><span className="flex items-center gap-2"><input type="radio" name="departmentVisibility" value={option.value} checked={departmentVisibility === option.value} onChange={() => setDepartmentVisibility(option.value)} className="accent-primary" /><span className="text-sm font-semibold text-ink">{option.title}</span></span><span className="mt-2 block text-xs text-slate-500">{option.help}</span></label>)}</div>
      </fieldset>
      <input type="search" aria-label="Search role permissions" placeholder="Find a permission" value={query} onChange={event => setQuery(event.target.value)} className="mt-3 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm" />
      {CAPABILITY_AREAS.map(area => {
         const items = area.items.filter(item => !(["canManageAdminRoles", "canViewResources", "canViewAllResources", "canViewDepartments", "canViewAllDepartments"] as string[]).includes(item.key) && (SCORING_ENABLED || !isScoringCapability(item.key)));
         if (!items.length) return null;
         return <fieldset key={area.key} className="mt-4" hidden={!items.some(item => `${area.title} ${item.label} ${item.description}`.toLowerCase().includes(query.toLowerCase()))}>
            <legend className="text-sm font-semibold text-ink">{area.title}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">{items.map(item => <label key={item.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-primary-soft">
               <input type="checkbox" name={item.key} defaultChecked={enabled.includes(item.key)} className="mt-1 h-4 w-4 accent-primary" />
               <span><span className="block text-sm font-medium text-ink">{item.label}</span><span className="mt-1 block text-xs text-slate-500">{item.description}</span></span>
            </label>)}</div>
         </fieldset>;
      })}
   </section>;
}
