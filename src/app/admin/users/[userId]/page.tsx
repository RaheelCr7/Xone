import Link from "next/link";
import { requireAnyCapability, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import { getUserProjectRelations, getUserProjectScopeOverride } from "@/lib/projectScope";
import { DISCIPLINES } from "@/lib/discipline";
import { available } from "@/lib/insights/availability";
import { currentMonthKey } from "@/lib/isoWeek";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import SearchableSelect from "@/components/ui/SearchableSelect";
import Button from "@/components/ui/Button";
import { AdminAccessToggle, AdminRoleControl, ProfileEditControl, ResetPasswordControl, SuspendControl, RemoveControl } from "@/components/UserAdminControls";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import { avatarUrl } from "@/lib/avatarUrl";
import {
  deactivateUserAction,
  reactivateUserAction,
  resetPasswordAction,
  suspendUserAction,
  unsuspendUserAction,
  updateSuperAdminAccessAction,
  updateUserAdminRoleAction,
  updateUserAction,
  updateUserProfileAction,
} from "../actions";
import { updateUserProjectScopeAction } from "./actions";

const RELATION_LABEL: Record<string, string> = {
  RESOURCE: "Resource",
  TEAM_LEAD: "Team Lead",
  DEVELOPMENT_MANAGER: "Development Manager",
  PROJECT_MANAGER: "Project Manager",
};

const TREND_LABEL: Record<string, string> = {
  improving: "↑ Improving",
  declining: "↓ Declining",
  stable: "→ Stable",
  no_data: "No data",
};

// A user's own AdminRole capabilities that normally grant org-wide default visibility -- the
// project-access override control is only meaningful (and only shown) for these.
const ORG_WIDE_DEFAULT_CAPABILITIES = ["canViewAllResources", "canManagePerformance"] as const;

export default async function UserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string; passwordReset?: string; profileUpdated?: string }>;
}) {
  const currentUser = await requireAnyCapability(["canManageUsers", "canSuspendUsers", "canResetPasswords", "canManageAdminRoles"]);
  const showLevel = canViewStaffLevel(currentUser);
  const { userId: userIdParam } = await params;
  const { error, passwordReset, profileUpdated } = await searchParams;
  const userId = Number(userIdParam);

  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true, department: true, adminRole: true },
  });
  if (!target) return <div className="p-8 text-slate-500">User not found.</div>;

  const [departments, roles, adminRoles, activeUsers, allProjects, performanceResult, relations, scopeOverride] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.adminRole.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { isActive: true, roleId: { not: null } }, select: { id: true, fullName: true } }),
    prisma.project.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, projectCode: true } }),
    available(() => getAuthorizedPerformanceSummary(currentUser, userId), "Performance data could not be loaded."),
    getUserProjectRelations(userId),
    getUserProjectScopeOverride(userId),
  ]);

  const performanceSummary = performanceResult.status === "AVAILABLE" ? performanceResult.data : null;
  const hasOrgWideDefaultCapability = ORG_WIDE_DEFAULT_CAPABILITIES.some((cap) => target.adminRole?.[cap] === true);

  const roleOptionsPlain = roles.map((r) => ({ value: String(r.id), label: r.name }));
  const departmentOptions = departments.map((d) => ({ value: String(d.id), label: d.name }));
  const adminRoleOptions = adminRoles.map((r) => ({ value: String(r.id), label: r.name }));
  const returnTo = `/admin/users/${userId}`;
  const formId = `edit-${userId}`;

  const capabilities = {
    canManageUsers: hasCapability(currentUser, "canManageUsers"),
    canSuspendUsers: hasCapability(currentUser, "canSuspendUsers"),
    canResetPasswords: hasCapability(currentUser, "canResetPasswords"),
    canManageAdminRoles: hasCapability(currentUser, "canManageAdminRoles"),
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <Link href="/admin/users" className="text-sm font-medium text-sky-600 hover:text-sky-800">
        &larr; User Management
      </Link>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {passwordReset && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Password reset.</div>}
      {profileUpdated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Profile updated.</div>}

      {/* Identity header */}
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Avatar name={target.fullName} size={56} imageUrl={avatarUrl(target)} />
        <div className="flex-1">
          <h1 className="text-3xl font-bold text-[#16213e]">{target.fullName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {target.jobTitle ?? (target.role?.name ?? "Super Admin")}
            {target.department && <span> &middot; {target.department.name}</span>}
            {showLevel && target.role && <span> &middot; Level: {target.role.name}</span>}
          </p>
        </div>
        <Badge variant={!target.isActive ? "neutral" : target.isSuspended ? "warning" : "success"}>
          {!target.isActive ? "Removed" : target.isSuspended ? "Suspended" : "Active"}
        </Badge>
      </div>

      {/* KPIs */}
      {performanceSummary && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-[#16213e]">KPIs</h2>
          <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
            <div>
              <p className="text-xs text-slate-400">Current Score</p>
              <p className="text-lg font-bold text-[#16213e]">{performanceSummary.currentScore ?? "—"}%</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Previous Score</p>
              <p className="text-lg font-bold text-slate-600">{performanceSummary.previousScore ?? "—"}%</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Trend</p>
              <p className="text-lg font-medium text-slate-600">{TREND_LABEL[performanceSummary.trend] ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Warning Status</p>
              <Badge variant={performanceSummary.warningStatus === "ON_TRACK" ? "success" : performanceSummary.warningStatus === "REVIEW_TRIGGERED" ? "danger" : "warning"}>
                {performanceSummary.warningStatus ?? "—"}
              </Badge>
            </div>
          </div>
          <div className="mt-4">
            <ScoreHistoryList userId={userId} monthKey={currentMonthKey()} canRaiseConcern={false} />
          </div>
        </Card>
      )}

      {/* Assigned projects */}
      <Card className="mt-6 overflow-x-auto p-0">
        <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Assigned projects</h2>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-5 py-3">Project</th>
              <th className="px-5 py-3">Role</th>
              <th className="px-5 py-3 text-center">Allocation</th>
              <th className="px-5 py-3">Start</th>
              <th className="px-5 py-3">Planned release</th>
            </tr>
          </thead>
          <tbody>
            {relations.map((r, i) => (
              <tr key={`${r.projectId}-${r.relation}-${i}`} className="border-b border-slate-50 last:border-0">
                <td className="px-5 py-3 font-medium text-[#16213e]">
                  {r.projectName} <span className="font-mono text-xs text-slate-400">{r.projectCode}</span>
                </td>
                <td className="px-5 py-3 text-slate-500">{RELATION_LABEL[r.relation]}</td>
                <td className="px-5 py-3 text-center">{r.allocationPercentage !== null ? `${r.allocationPercentage}%` : "—"}</td>
                <td className="px-5 py-3 text-slate-500">{r.startDate ? r.startDate.toLocaleDateString() : "—"}</td>
                <td className="px-5 py-3 text-slate-500">{r.plannedReleaseDate ? r.plannedReleaseDate.toLocaleDateString() : "—"}</td>
              </tr>
            ))}
            {relations.length === 0 && (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">No project relationships. This person is on the bench.</td></tr>
            )}
          </tbody>
        </table>
      </Card>

      {/* Project access override */}
      {hasOrgWideDefaultCapability && capabilities.canManageUsers && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-[#16213e]">Project access</h2>
          <p className="mt-1 text-xs text-slate-400">
            This person&apos;s Admin Role normally sees every project org-wide. Tick specific project(s) to
            restrict them to just those — leave everything unticked for the org-wide default.
          </p>
          <p className="mt-2 text-xs font-medium text-slate-500">
            Currently: {scopeOverride === null ? "Org-wide (default)" : `Restricted to ${scopeOverride.length} project(s)`}
          </p>
          <form action={updateUserProjectScopeAction} className="mt-3">
            <input type="hidden" name="userId" value={userId} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {allProjects.map((p) => (
                <label key={p.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <input type="checkbox" name="projectId" value={p.id} defaultChecked={scopeOverride?.includes(p.id) ?? false} />
                  {p.name}
                </label>
              ))}
            </div>
            <Button type="submit" className="mt-3">Save project access</Button>
          </form>
        </Card>
      )}

      {/* Edit controls */}
      {!target.isSuperAdmin && capabilities.canManageUsers && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-[#16213e]">Details</h2>
          <form id={formId} action={updateUserAction}>
            <input type="hidden" name="userId" value={target.id} />
            <input type="hidden" name="returnTo" value={returnTo} />
          </form>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            <div>
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Job title</label>
              <input form={formId} name="jobTitle" defaultValue={target.jobTitle ?? ""} placeholder="Shown to everyone" className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Discipline</label>
              <SearchableSelect form={formId} name="discipline" defaultValue={target.discipline ?? ""} emptyOptionLabel="(none)" options={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))} className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Staff role (Level — admin-only)</label>
              <SearchableSelect form={formId} name="roleId" defaultValue={String(target.roleId ?? "")} options={roleOptionsPlain} className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Department</label>
              <SearchableSelect form={formId} name="departmentId" defaultValue={String(target.departmentId ?? "")} options={departmentOptions} className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Reports to</label>
              <SearchableSelect
                form={formId}
                name="reportsToId"
                defaultValue={String(target.reportsToId ?? "")}
                emptyOptionLabel="(none — top of hierarchy)"
                options={activeUsers.filter((u) => u.id !== target.id).map((u) => ({ value: String(u.id), label: u.fullName }))}
                className="mt-1"
              />
            </div>
          </div>
          <button form={formId} type="submit" className="mt-3 text-xs font-medium text-[#16213e] hover:underline">
            Save details
          </button>
        </Card>
      )}

      {/* Account controls */}
      <Card className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Account</h2>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          {target.isSuperAdmin && capabilities.canManageAdminRoles && (
            <AdminAccessToggle userId={target.id} isAdmin={target.isAdmin} updateSuperAdminAccessAction={updateSuperAdminAccessAction} label="Super Admin" returnTo={returnTo} />
          )}
          {!target.isSuperAdmin && capabilities.canManageAdminRoles && (
            <AdminRoleControl userId={target.id} adminRoleId={target.adminRoleId} adminRoleOptions={adminRoleOptions} updateUserAdminRoleAction={updateUserAdminRoleAction} returnTo={returnTo} />
          )}
          {capabilities.canManageUsers && (
            <ProfileEditControl user={target} updateUserProfileAction={updateUserProfileAction} returnTo={returnTo} />
          )}
          {capabilities.canResetPasswords && (
            <ResetPasswordControl userId={target.id} resetPasswordAction={resetPasswordAction} returnTo={returnTo} />
          )}
          {!target.isActive ? (
            capabilities.canManageUsers && (
              <form action={reactivateUserAction}>
                <input type="hidden" name="userId" value={target.id} />
                <input type="hidden" name="returnTo" value={returnTo} />
                <button type="submit" className="text-xs font-medium text-sky-600 hover:text-sky-800">Reactivate</button>
              </form>
            )
          ) : (
            <>
              {capabilities.canSuspendUsers && (
                <SuspendControl userId={target.id} isSuspended={target.isSuspended} suspendUserAction={suspendUserAction} unsuspendUserAction={unsuspendUserAction} returnTo={returnTo} />
              )}
              {capabilities.canManageUsers && (
                <RemoveControl userId={target.id} fullName={target.fullName} deactivateUserAction={deactivateUserAction} returnTo={returnTo} />
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
