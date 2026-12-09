import Link from "next/link";
import DownloadMenu from "@/components/DownloadMenu";
import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { RESOURCE_GROUPS, parseResourceGroup } from "@/lib/resourceGroups";
import { formatDayShort } from "@/lib/leave/leaveRules";
import type { ListPerson } from "@/lib/allocationList";
import NoAccess from "@/components/NoAccess";
import { disciplineLabel, parseDiscipline } from "@/lib/discipline";
import { getAssignableProjects } from "@/lib/resourceManage";
import SavedBoardFilters from "@/components/SavedBoardFilters";
import AllocationBoard from "@/components/AllocationBoard";
import { getBoardColumns } from "@/lib/resourceBoardColumns";
import AllocationList from "@/components/AllocationList";
import { DropStrip, ProjectDropChip, type DragMode } from "@/components/resourceDnd";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";

const STATUS_KEYS = ["FULLY_ALLOCATED", "PARTIALLY_AVAILABLE", "BENCH", "OVERALLOCATED"] as const;

export default async function AllocationBoardPage({ searchParams }: { searchParams: Promise<{ discipline?: string; status?: string; group?: string; view?: string; unit?: string; department?: string; role?: string }> }) {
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
   const departmentFilter = Number.isInteger(Number(sp.department)) && sp.department ? Number(sp.department) : null;
   const [{ rows: boardRows, projects: boardProjects }, dropProjects] = await Promise.all([
      getAllocationBoard(user),
      canAssign || canMove ? getAssignableProjects() : Promise.resolve([]),
   ]);

   const allGroupRows = boardRows.filter((row) => row.group === group && (departmentFilter === null || row.departmentId === departmentFilter));
   const roleLabel = (row: (typeof boardRows)[number]) => (showLevel ? row.roleName : row.jobTitle) || "Role not set";
   const roleFilter = sp.role || null;
   const roleOptions = [...new Set(allGroupRows.map(roleLabel))].sort((a, b) => a.localeCompare(b));
   const groupRows = allGroupRows.filter((row) => !roleFilter || roleLabel(row) === roleFilter);
   const groupCounts = Object.fromEntries(RESOURCE_GROUPS.map((g) => [g.key, boardRows.filter((row) => row.group === g.key).length]));
   const inStatus = (row: (typeof groupRows)[number], key: (typeof STATUS_KEYS)[number]) => row.status === key && (key !== "BENCH" || row.requiresProject);
   const boardData = boardView
      ? await getBoardColumns({
         actor: user,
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
   if (roleFilter) query.set("role", roleFilter);
   if (departmentFilter !== null) query.set("department", String(departmentFilter));
   if (group !== "DEVELOPMENT") query.set("group", group);
   const viewHref = (board: boolean) => {
      const params = new URLSearchParams();
      if (group !== "DEVELOPMENT") params.set("group", group);
      if (!board) params.set("view", "list");
      if (roleFilter) params.set("role", roleFilter);
      if (departmentFilter !== null) params.set("department", String(departmentFilter));
      return params.size ? `/resources?${params}` : "/resources";
   };
   const roleHref = (role: string | null) => {
      const params = new URLSearchParams();
      if (group !== "DEVELOPMENT") params.set("group", group);
      if (!boardView) params.set("view", "list");
      if (departmentFilter !== null) params.set("department", String(departmentFilter));
      if (role) params.set("role", role);
      return params.size ? `/resources?${params}` : "/resources";
   };
   const tabHref = (key: string) => {
      const params = new URLSearchParams();
      if (key !== "DEVELOPMENT") params.set("group", key);
      if (!boardView) params.set("view", "list");
      return params.size ? `/resources?${params}` : "/resources";
   };
   const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${active ? "bg-primary text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="text-3xl font-bold text-ink">Resource Allocation</h1>
            {/* A file download, not a page navigation. */}
            <div className="flex items-center gap-2">
               <div role="group" aria-label="View" className="inline-flex rounded-lg border border-slate-200 bg-surface p-0.5 text-sm" data-testid="view-switch">
                  <Link href={viewHref(true)} aria-current={boardView ? "true" : undefined} className={`rounded-md px-3 py-1 font-medium ${boardView ? "bg-primary text-white" : "text-slate-600 hover:bg-slate-100"}`}>Board</Link>
                  <Link href={viewHref(false)} aria-current={boardView ? undefined : "true"} className={`rounded-md px-3 py-1 font-medium ${boardView ? "text-slate-600 hover:bg-slate-100" : "bg-primary text-white"}`}>List</Link>
               </div>
               <DownloadMenu />
            </div>
         </div>
         <p className="mt-1 text-sm text-slate-500">
            Find available employees and manage their project assignments.
         </p>
         <div className="mt-5"><ResourceWorkspace user={user} active="allocation" /></div>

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

         <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Filter by employee role">
            <Link href={roleHref(null)} aria-current={!roleFilter ? "true" : undefined} className={chip(!roleFilter)}>All roles <span className="ml-1 opacity-70">{allGroupRows.length}</span></Link>
            {roleOptions.map((role) => <Link key={role} href={roleHref(role)} aria-current={roleFilter === role ? "true" : undefined} className={chip(roleFilter === role)}>{role} <span className="ml-1 opacity-70">{allGroupRows.filter((row) => roleLabel(row) === role).length}</span></Link>)}
         </div>

         {boardView ? (
            <div className="mt-4">
               <AllocationBoard
                  people={boardPeople}
                  columns={boardData}
                  disciplines={[]}
                  canAssign={canAssign}
                  canMove={canMove}
                  todayIso={new Date().toISOString().slice(0, 10)}
               />
            </div>
         ) : (
         <>
         <div className="mt-3"><SavedBoardFilters currentQuery={query.toString()} /></div>

         {dropProjects.length > 0 && (
            <details className="mt-3 rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm">
               <summary className="cursor-pointer font-medium text-slate-600">Quick assign by dragging</summary>
               <DropStrip hint="Drop an employee onto a project, then confirm the assignment.">
                  {dropProjects.map((p) => <ProjectDropChip key={p.id} projectId={p.id}>{p.name}</ProjectDropChip>)}
               </DropStrip>
            </details>
         )}

         <AllocationList people={listPeople} />
         </>
         )}
      </div>
   );
}
