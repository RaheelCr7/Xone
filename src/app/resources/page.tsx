import Link from "next/link";
import DownloadMenu from "@/components/DownloadMenu";
import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { getResourceDashboardStats } from "@/lib/resourceBoard";
import { RESOURCE_GROUPS, parseResourceGroup } from "@/lib/resourceGroups";
import { formatDayShort } from "@/lib/leave/leaveRules";
import type { ListPerson } from "@/lib/allocationList";
import NoAccess from "@/components/NoAccess";
import { DISCIPLINES, disciplineLabel, parseDiscipline } from "@/lib/discipline";
import { getAssignableProjects } from "@/lib/resourceManage";
import SavedBoardFilters from "@/components/SavedBoardFilters";
import AllocationBoard from "@/components/AllocationBoard";
import { getBoardColumns } from "@/lib/resourceBoardColumns";
import AllocationList from "@/components/AllocationList";
import { DropStrip, ProjectDropChip, type DragMode } from "@/components/resourceDnd";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { getUnitOptions } from "@/lib/units";

const STATUS_KEYS = ["FULLY_ALLOCATED", "PARTIALLY_AVAILABLE", "BENCH", "OVERALLOCATED"] as const;

export default async function AllocationBoardPage({ searchParams }: { searchParams: Promise<{ discipline?: string; status?: string; group?: string; view?: string; unit?: string; department?: string }> }) {
   const user = await requireUser();
   const showLevel = canViewStaffLevel(user);
   const canView = hasCapability(user, "canViewResources") || hasCapability(user, "canViewBench");
   if (!canView) return <NoAccess />;

   const sp = await searchParams;
   const discipline = parseDiscipline(sp.discipline);
   const group = parseResourceGroup(sp.group);
   const status = STATUS_KEYS.find((key) => key === sp.status) ?? null;
   const boardView = sp.view !== "list";
   const canAssign = hasCapability(user, "canAssignResources");
   const canMove = canAssign && hasCapability(user, "canScheduleRelease");
   const unitFilter = Number.isInteger(Number(sp.unit)) && sp.unit ? Number(sp.unit) : null;
   const departmentFilter = Number.isInteger(Number(sp.department)) && sp.department ? Number(sp.department) : null;
   const [{ rows: boardRows, projects: boardProjects }, dropProjects, unitOptions] = await Promise.all([
      getAllocationBoard(user),
      canAssign || canMove ? getAssignableProjects() : Promise.resolve([]),
      getUnitOptions(),
   ]);

   const groupRows = boardRows.filter((row) => row.group === group && (unitFilter === null || row.unitId === unitFilter) && (departmentFilter === null || row.departmentId === departmentFilter));
   const groupCounts = Object.fromEntries(RESOURCE_GROUPS.map((g) => [g.key, boardRows.filter((row) => row.group === g.key).length]));
   const upcoming = await getResourceDashboardStats(user, groupRows.map((row) => row.userId));
   // Bench only counts people who are expected to be on a project (Project Delivery unit).
   const inStatus = (row: (typeof groupRows)[number], key: (typeof STATUS_KEYS)[number]) => row.status === key && (key !== "BENCH" || row.requiresProject);
   const countStatus = (key: (typeof STATUS_KEYS)[number]) => groupRows.filter((row) => inStatus(row, key)).length;
   const stats = {
      totalResources: groupRows.length,
      fullyAllocated: countStatus("FULLY_ALLOCATED"),
      partiallyAvailable: countStatus("PARTIALLY_AVAILABLE"),
      bench: countStatus("BENCH"),
      overallocated: countStatus("OVERALLOCATED"),
      upcomingReleases: upcoming.upcomingReleases,
   };
   const boardData = boardView
      ? await getBoardColumns({
         userIds: groupRows.map((row) => row.userId),
         actorId: user.id,
         canAssign,
         canMove,
         canReleaseAll: hasCapability(user, "canScheduleRelease") || hasCapability(user, "canManageProjectTeams"),
         includeDemand: canAssign,
      })
      : [];
   const boardPeople = groupRows.map((row) => ({
      userId: row.userId,
      name: row.fullName,
      subtitle: [(showLevel ? row.roleName : row.jobTitle) ?? "", disciplineLabel(row.discipline)].filter(Boolean).join(" · "),
      discipline: row.discipline,
      total: row.totalAllocation,
   }));
   const projectName = new Map(boardProjects.map((p) => [p.id, p.name]));

   const allRows = groupRows;
   const rows = allRows.filter((row) => (!discipline || row.discipline === discipline) && (!status || inStatus(row, status)));
   const dragModeFor = (row: (typeof allRows)[number]): DragMode | null => {
      if (row.totalAllocation >= 100 && canMove) return "move";
      if (canAssign) return "assign";
      return canMove && row.totalAllocation > 0 ? "move" : null;
   };
   const leaveOf = (row: (typeof allRows)[number]): Pick<ListPerson, "leave" | "leaveRank"> => {
      const { status: leaveStatus, upcoming } = row.leave;
      if (leaveStatus === "ON_LEAVE") return { leave: { label: "On leave", tone: "danger" }, leaveRank: 0 };
      if (leaveStatus === "PARTIAL") return { leave: { label: "Partial (half day)", tone: "warning" }, leaveRank: 0 };
      if (leaveStatus === "INACTIVE") return { leave: { label: "Inactive", tone: "neutral" }, leaveRank: null };
      if (upcoming) return { leave: { label: `Leave from ${formatDayShort(upcoming.startDate)}`, tone: "neutral" }, leaveRank: upcoming.startDate.getTime() };
      return { leave: null, leaveRank: null };
   };
   const listPeople: ListPerson[] = boardView ? [] : rows.map((row) => ({
      userId: row.userId,
      name: row.fullName,
      role: (showLevel ? row.roleName : row.jobTitle) ?? "",
      discipline: disciplineLabel(row.discipline),
      status: row.status,
      requiresProject: row.requiresProject,
      total: row.totalAllocation,
      free: row.availableCapacity,
      shared: row.isShared,
      projects: [...row.projectAllocations].map(([id, percent]) => ({ id, name: projectName.get(id) ?? `Project ${id}`, percent })).sort((a, b) => b.percent - a.percent),
      dragMode: dragModeFor(row),
      ...leaveOf(row),
   }));
   const query = new URLSearchParams();
   if (discipline) query.set("discipline", discipline);
   if (status) query.set("status", status);
   if (group !== "DEVELOPMENT") query.set("group", group);
   const hrefWith = (next: { discipline?: string | null; status?: string | null; group?: string }) => {
      const params = new URLSearchParams();
      const g = next.group ?? group;
      if (g !== "DEVELOPMENT") params.set("group", g);
      if (!boardView) params.set("view", "list");
      const d = next.discipline === undefined ? discipline : next.discipline;
      const st = next.status === undefined ? status : next.status;
      if (d) params.set("discipline", d);
      if (st) params.set("status", st);
      return params.size ? `/resources?${params}` : "/resources";
   };
   const viewHref = (board: boolean) => {
      const params = new URLSearchParams();
      if (group !== "DEVELOPMENT") params.set("group", group);
      if (!board) params.set("view", "list");
      return params.size ? `/resources?${params}` : "/resources";
   };
   const tabHref = (key: string) => {
      const params = new URLSearchParams();
      if (key !== "DEVELOPMENT") params.set("group", key);
      if (!boardView) params.set("view", "list");
      return params.size ? `/resources?${params}` : "/resources";
   };
   const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${active ? "bg-primary text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;
   const summary: { key: (typeof STATUS_KEYS)[number]; label: string; value: number; tone: string }[] = [
      { key: "FULLY_ALLOCATED", label: "Fully allocated", value: stats.fullyAllocated, tone: "bg-emerald-500" },
      { key: "PARTIALLY_AVAILABLE", label: "Partly free", value: stats.partiallyAvailable, tone: "bg-amber-500" },
      { key: "BENCH", label: "Bench", value: stats.bench, tone: "bg-violet-500" },
      { key: "OVERALLOCATED", label: "Over-allocated", value: stats.overallocated, tone: "bg-rose-500" },
   ];

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="allocation" />
         <div className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="text-3xl font-bold text-ink">Resource Allocation</h1>
            {/* A file download, not a page navigation. */}
            <div className="flex items-center gap-2">
               <div role="group" aria-label="View" className="inline-flex rounded-lg border border-slate-200 bg-surface p-0.5 text-sm" data-testid="view-switch">
                  <Link href={viewHref(true)} aria-current={boardView ? "true" : undefined} className={`rounded-md px-3 py-1 font-medium ${boardView ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100"}`}>Board</Link>
                  <Link href={viewHref(false)} aria-current={boardView ? undefined : "true"} className={`rounded-md px-3 py-1 font-medium ${boardView ? "text-slate-600 hover:bg-slate-100" : "bg-primary text-white"}`}>List</Link>
               </div>
               <DownloadMenu units={unitOptions.map((u) => ({ id: u.id, name: u.name }))} />
            </div>
         </div>
         <p className="mt-1 text-sm text-slate-500">
            Current allocation across all active projects. Switch between Board (drag people between projects) and List on any tab.
         </p>

         <div role="tablist" aria-label="Team" className="mt-5 flex flex-wrap gap-1 border-b border-slate-200" data-testid="board-tabs">
            {RESOURCE_GROUPS.map((g) => (
               <Link
                  key={g.key}
                  role="tab"
                  aria-selected={group === g.key}
                  title={g.hint}
                  href={tabHref(g.key)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${group === g.key ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}
               >
                  {g.label} <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">{groupCounts[g.key]}</span>
               </Link>
            ))}
         </div>

         <div className="mt-4 flex flex-wrap items-stretch gap-2" data-testid="board-summary">
            <div className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-on-primary">
               <span className="text-xl font-bold">{stats.totalResources}</span>
               <span className="text-xs opacity-80">people</span>
            </div>
            {summary.map((item) => boardView ? (
               <div key={item.key} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2">
                  <span className={`h-2 w-2 rounded-full ${item.tone}`} aria-hidden />
                  <span className="text-lg font-bold text-ink">{item.value}</span>
                  <span className="text-xs text-slate-500">{item.label}</span>
               </div>
            ) : (
               <Link
                  key={item.key}
                  href={hrefWith({ status: status === item.key ? null : item.key })}
                  aria-pressed={status === item.key}
                  className={`flex items-center gap-2 rounded-xl border px-4 py-2 transition hover:-translate-y-px hover:shadow-[var(--shadow-card)] ${status === item.key ? "border-primary bg-primary-soft" : "border-slate-200 bg-surface"}`}
               >
                  <span className={`h-2 w-2 rounded-full ${item.tone}`} aria-hidden />
                  <span className="text-lg font-bold text-ink">{item.value}</span>
                  <span className="text-xs text-slate-500">{item.label}</span>
               </Link>
            ))}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2">
               <span className="text-lg font-bold text-ink">{stats.upcomingReleases}</span>
               <span className="text-xs text-slate-500">leaving in 30 days</span>
            </div>
         </div>

         {boardView ? (
            <div className="mt-4">
               <AllocationBoard
                  people={boardPeople}
                  columns={boardData}
                  disciplines={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))}
                  canAssign={canAssign}
                  canMove={canMove}
                  todayIso={new Date().toISOString().slice(0, 10)}
               />
            </div>
         ) : (
         <>
         <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="discipline-filter">
            <Link href={hrefWith({ discipline: null })} className={chip(!discipline)}>All disciplines</Link>
            {DISCIPLINES.map((d) => (
               <Link key={d.value} href={hrefWith({ discipline: d.value })} className={chip(discipline === d.value)}>{d.label}</Link>
            ))}
            {(discipline || status) && <span className="text-xs text-slate-400">{rows.length} shown</span>}
            {(discipline || status) && <Link href={hrefWith({ discipline: null, status: null })} className="text-xs font-medium text-primary hover:underline">Clear filters</Link>}
         </div>
         <div className="mt-3"><SavedBoardFilters currentQuery={query.toString()} /></div>

         {dropProjects.length > 0 && (
            <DropStrip hint="Drag a person onto a project to open the assign / move form. Nothing is saved until you confirm there. Or use the ⇄ button next to a name.">
               {dropProjects.map((p) => <ProjectDropChip key={p.id} projectId={p.id}>{p.name}</ProjectDropChip>)}
            </DropStrip>
         )}

         <AllocationList people={listPeople} />
         </>
         )}
      </div>
   );
}
