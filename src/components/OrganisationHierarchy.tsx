"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import SubmitButton from "@/components/ui/SubmitButton";
import NavIcon from "@/components/NavIcon";
import { buttonClass } from "@/components/ui/buttonStyles";
import { hierarchyMatches, organisationForest, reportingDescendants, type OrganisationData, type OrganisationNode, type OrganisationPerson } from "@/lib/organisationHierarchyCore";
import { saveReportingAction } from "@/app/admin/hierarchy/actions";

const field = "mt-1 block w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30";
const label = "text-xs font-medium text-slate-600";
const smallLink = buttonClass({ variant: "secondary", size: "sm" });

function ReportingEditor({ person, data, onClose }: { person: OrganisationPerson; data: OrganisationData; onClose: () => void }) {
   const [roleId, setRole] = useState(String(person.roleId ?? ""));
   const [departmentId, setDepartment] = useState(String(person.departmentId ?? ""));
   const role = data.roles.find((r) => String(r.id) === roleId);
   const descendants = reportingDescendants(data.people, person.id);
   const managers = data.people.filter((p) => p.active && !p.suspended && !p.systemAdmin && !descendants.has(p.id));
   return <Card><div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-ink">Edit {person.name}</h2><button onClick={onClose} className={smallLink}>Close</button></div>
      <p className="mt-2 text-xs leading-5 text-slate-500">Changing the manager moves this person and their reporting team together. Reporting lines affect approval routing and data visibility. Project allocations remain separate.</p>
      <form action={saveReportingAction} className="mt-4 space-y-3">
         <input type="hidden" name="employeeId" value={person.id} />
         <label className={label}>Employee role<select name="roleId" required className={field} value={roleId} onChange={(e) => { setRole(e.target.value); const next = data.roles.find((r) => String(r.id) === e.target.value); if (next?.departmentId) setDepartment(String(next.departmentId)); }}><option value="">Choose employee role</option>{data.roles.map((r) => <option key={r.id} value={r.id}>{r.name}{r.topLevel ? " · top level" : ""}</option>)}</select></label>
         <label className={label}>Department<select name="departmentId" required className={field} value={departmentId} onChange={(e) => setDepartment(e.target.value)}><option value="">Choose department</option>{data.departments.filter((d) => d.active && (!role?.departmentId || d.id === role.departmentId)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
         <label className={label}>Job title<input name="jobTitle" maxLength={120} defaultValue={person.title} className={field} /></label>
         {role?.topLevel ? <><input type="hidden" name="reportsToId" value="" /><p className="rounded-xl bg-primary-soft p-3 text-sm text-primary">Top-level employee role: no reporting manager.</p></> : <label className={label}>Reports to<select name="reportsToId" required defaultValue={person.reportsToId ?? ""} className={field}><option value="">Choose manager</option>{managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.name} · {manager.title || manager.roleName}</option>)}</select></label>}
         <SubmitButton pendingLabel="Saving hierarchy…">Save reporting line</SubmitButton>
      </form>
      <Link href={`/admin/users/${person.id}?tab=overview`} className={`${smallLink} mt-3`}>Open employee record</Link>
   </Card>;
}

export default function OrganisationHierarchy({ data }: { data: OrganisationData }) {
   const [view, setView] = useState<"reporting" | "structure">("reporting");
   const [query, setQuery] = useState("");
   const [department, setDepartmentFilter] = useState("");
   const [includeInactive, setIncludeInactive] = useState(false);
   const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
   const [selectedId, setSelected] = useState<number | null>(null);
   const forest = useMemo(() => organisationForest(data.people), [data.people]);
   const { matches, visible } = useMemo(() => hierarchyMatches(data.people, query, department, includeInactive), [data.people, query, department, includeInactive]);
   const people = data.people.filter((p) => !p.systemAdmin);
   const selected = data.people.find((p) => p.id === selectedId);
   const active = people.filter((p) => p.active);
   const activeHeads = active.filter((p) => p.topLevel);
   const byId = new Map(data.people.map((p) => [p.id, p]));
   function toggle(id: number) { setCollapsed((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
   function edit(person: OrganisationPerson) { setSelected(person.id); }
   function employeeCard(person: OrganisationPerson, context = false) {
      const department = data.departments.find((d) => d.id === person.departmentId);
      const manager = person.reportsToId === null ? null : byId.get(person.reportsToId);
      return <div className={`flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-surface p-3 ${context ? "opacity-65" : ""}`}>
         <Avatar name={person.name} size={32} /><div className="min-w-40 flex-1">{data.canEdit ? <Link href={`/admin/users/${person.id}`} className="font-semibold text-ink hover:text-primary">{person.name}</Link> : <span className="font-semibold text-ink">{person.name}</span>}<p className="text-xs text-slate-500">{person.title || person.roleName} · {department?.name ?? "No department"}</p><p className="text-xs text-slate-400">{manager ? `Reports to ${manager.name}` : person.topLevel ? "Top of reporting hierarchy" : "Reporting manager not set"}</p></div>
         {person.topLevel && <Badge variant="neutral">Leadership</Badge>}{!person.active && <Badge variant="neutral">Inactive</Badge>}{person.suspended && <Badge variant="warning">Suspended</Badge>}
         {data.canEdit && person.active && !person.suspended && <button onClick={() => edit(person)} className={smallLink}><NavIcon id="sliders" className="h-3.5 w-3.5" />Edit reporting</button>}
      </div>;
   }
   function branch(node: OrganisationNode): React.ReactNode {
      if (!visible.has(node.person.id)) return null;
      const children = node.children.filter((child) => visible.has(child.person.id));
      const isCollapsed = collapsed.has(node.person.id) && !query.trim();
      return <li key={node.person.id} className="min-w-0 space-y-2">
         <div className="flex items-start gap-2"><button type="button" onClick={() => toggle(node.person.id)} disabled={!children.length} aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${node.person.name}'s team`} aria-expanded={children.length ? !isCollapsed : undefined} className="mt-3 h-7 w-7 shrink-0 rounded-lg border border-slate-200 bg-surface text-slate-500 disabled:opacity-30">{children.length ? isCollapsed ? "+" : "−" : "·"}</button><div className="min-w-0 flex-1">{employeeCard(node.person, !matches.has(node.person.id))}{node.issues.length > 0 && <p className="mt-1 text-xs text-amber-700">{node.issues.join(" · ")}</p>}{children.length > 0 && <p className="mt-1 text-xs text-slate-400">{node.children.length} direct {node.children.length === 1 ? "report" : "reports"}</p>}</div></div>
         {children.length > 0 && !isCollapsed && <ul className="ml-3 space-y-3 border-l border-slate-200 pl-4 sm:ml-6 sm:pl-5">{children.map(branch)}</ul>}
      </li>;
   }
   return <div className="space-y-5">
      {data.departments.filter((d) => data.roles.some((role) => role.departmentId === d.id && role.hierarchyOrder != null)).map((department) => <Card key={`roles-${department.id}`}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-ink">{department.name} role hierarchy</h2>{data.canEdit && <Link href="/admin/roles" className={smallLink}>Manage employee roles</Link>}</div><ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{data.roles.filter((role) => role.departmentId === department.id && role.hierarchyOrder != null).map((role) => { const count = data.people.filter((person) => person.active && !person.systemAdmin && person.roleId === role.id).length; return <li key={role.id} className="rounded-xl border border-slate-200 p-3"><span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary-soft text-xs font-semibold text-primary">{role.hierarchyOrder}</span><p className="mt-2 text-sm font-semibold text-ink">{role.name}</p><p className="mt-1 text-xs text-slate-500">{count ? `${count} ${count === 1 ? "person" : "people"}` : "No employee assigned"}</p></li>; })}</ol><p className="mt-3 text-xs text-slate-500">Highest level first. Assign employees to these roles and set their named reporting managers below. Existing employee reporting lines and access rules are retained.</p></Card>)}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[["Active employees", active.length], ["Active departments", data.departments.filter((d) => d.active).length], ["Top-level leaders", activeHeads.length]].map(([title, count]) => <Card key={title}><p className="text-xs text-slate-500">{title}</p><p className="mt-2 text-2xl font-bold text-ink">{count}</p></Card>)}</div>
      {data.canEdit && <Card><h2 className="font-semibold text-ink">Build your organisation</h2><p className="mt-1 text-sm text-slate-500">Create departments and employee roles, then add employees and set their managers. Every resource belongs to a department. There is no fixed limit on reporting levels.</p><div className="mt-3 flex flex-wrap gap-2"><Link href="/admin/departments/new" className={smallLink}>Add department</Link><Link href="/admin/roles?new=1" className={smallLink}>Add employee role</Link><Link href="/admin/users/new" className={smallLink}>Add employee</Link></div></Card>}
      <Card><div className="flex flex-wrap items-center gap-3"><div className="flex rounded-xl bg-slate-100 p-1">{[{ key: "reporting", name: "Reporting chart" }, { key: "structure", name: "Departments" }].map((item) => <button key={item.key} onClick={() => setView(item.key as typeof view)} aria-pressed={view === item.key} className={`rounded-lg px-3 py-2 text-sm font-medium ${view === item.key ? "bg-surface text-primary shadow-sm" : "text-slate-500"}`}>{item.name}</button>)}</div><input value={query} onChange={(e) => setQuery(e.target.value)} className={`${field} mt-0 min-w-52 flex-1`} placeholder="Find a person, title or employee role" aria-label="Search hierarchy" /><select aria-label="Filter department" value={department} onChange={(e) => setDepartmentFilter(e.target.value)} className={`${field} mt-0 w-auto`}><option value="">All departments</option>{data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><label className="text-xs text-slate-600"><input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} className="mr-2" />Include inactive employees</label></div><p className="mt-3 text-xs text-slate-500">{matches.size} matching people. Managers remain visible for context. Every resource belongs to a department. Managers can lead across departments. Super Admin accounts sit outside the business reporting hierarchy.</p></Card>
      <div className={`grid items-start gap-5 ${selected && data.canEdit ? "xl:grid-cols-[minmax(0,1fr)_360px]" : ""}`}>
         <div className="min-w-0 space-y-4">
            {view === "reporting" ? <Card><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-ink">Organisation reporting chart</h2><div className="flex gap-2"><button onClick={() => setCollapsed(new Set())} className={smallLink}>Expand all</button><button onClick={() => setCollapsed(new Set(people.map((p) => p.id)))} className={smallLink}>Collapse all</button></div></div>{matches.size ? <ul className="space-y-5">{forest.map(branch)}</ul> : <p className="py-8 text-center text-sm text-slate-500">No people match these filters.</p>}</Card> : <>
               {data.departments.filter((d) => !department || String(d.id) === department).map((d) => <Card key={d.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-lg font-semibold text-ink">{d.name}{!d.active && " · Inactive"}</h2><p className="text-xs text-slate-500">Department head: {d.headName ?? "Not assigned"}</p><p className="mt-1 text-xs text-slate-400">Employee roles: {data.roles.filter((r) => r.departmentId === d.id).map((r) => r.name).join(", ") || "None created"}</p></div>{data.canEdit && <Link href={`/admin/departments/${d.id}`} className={smallLink}>Manage department</Link>}</div><div className="mt-3 space-y-2">{people.filter((p) => p.departmentId === d.id && matches.has(p.id)).map((p) => <div key={p.id}>{employeeCard(p)}</div>)}</div></Card>)}
               {people.some((p) => p.departmentId === null && matches.has(p.id)) && <Card><h2 className="font-semibold text-amber-800">Department assignment required</h2><p className="mt-1 text-sm text-slate-500">Assign these resources to a department.</p><div className="mt-3 space-y-2">{people.filter((p) => p.departmentId === null && matches.has(p.id)).map((p) => <div key={p.id}>{employeeCard(p)}</div>)}</div></Card>}
            </>}
         </div>
         {selected && data.canEdit && <aside className="order-first xl:sticky xl:top-24 xl:order-last"><ReportingEditor key={`${selected.id}-${selected.roleId}-${selected.departmentId}-${selected.reportsToId}-${selected.title}`} person={selected} data={data} onClose={() => setSelected(null)} /></aside>}
      </div>

   </div>;
}
