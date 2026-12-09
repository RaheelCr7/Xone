import { getAuthorizedEmployeeProfile } from "@/lib/employeeProfile";
import NoAccess from "@/components/NoAccess";
import { SCORING_ENABLED } from "@/lib/features";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { canAssignStaffRole } from "@/lib/staffRoleAccess";
import { sortStaffRoles } from "@/lib/staffRoleHierarchy";
import { userRef } from "@/lib/selects";
import { Fragment } from "react";
import Link from "next/link";
import { requireAnyCapability, hasCapability, canViewStaffLevel, isSuperAdmin } from "@/lib/auth";
import { canManageLeave } from "@/lib/leave/leaveService";
import { EMPLOYMENT_TYPES, employmentTypeLabel, formatJoiningDate, joiningDateInputValue } from "@/lib/employeeRecord";
import { prisma } from "@/lib/prisma";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import { getUserProjectRelations, getUserProjectScopeOverride } from "@/lib/projectScope";
import { getAllDescendants, getApprovalChain, getDirectReports } from "@/lib/hierarchy";
import { DISCIPLINES } from "@/lib/discipline";
import { available } from "@/lib/insights/availability";
import { currentMonthKey } from "@/lib/isoWeek";
import { describeCapabilities } from "@/lib/capabilityCatalog";
import { attentionFlags } from "@/lib/userAdminFlags";
import { requiresProject } from "@/lib/projectRequirement";
import { getLiveAllocation } from "@/lib/resource/public";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import SearchableSelect from "@/components/ui/SearchableSelect";
import Button from "@/components/ui/Button";
import { buttonClass } from "@/components/ui/buttonStyles";
import { AdminAccessToggle, ProfileEditControl, ResetPasswordControl, SuspendControl, RemoveControl } from "@/components/UserAdminControls";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import ResourceActions from "@/components/ResourceActions";
import ResourceFeedback, { type ResourceFeedbackParams } from "@/components/ResourceFeedback";
import { getResourceManageContext } from "@/lib/resourceManage";
import { avatarUrl } from "@/lib/avatarUrl";
import {
  deactivateUserAction,
  reactivateUserAction,
  resetPasswordAction,
  suspendUserAction,
  unsuspendUserAction,
  updateSuperAdminAccessAction,
  updateUserFieldAction,
  updateUserProfileAction,
} from "../actions";
import { updateUserProjectScopeAction } from "./actions";
import { accountLabel } from "@/lib/accountLabel";
import { Stat, toneOf } from "@/components/UnitsBits";

const RELATION_LABEL: Record<string, string> = {
  RESOURCE: "Resource",
  TEAM_LEAD: "Team Lead",
  DEVELOPMENT_MANAGER: "Development Manager",
  PROJECT_MANAGER: "Project Manager",
};

const ASSIGNMENT_STATUS_LABEL: Record<string, string> = {
  PLANNED: "Planned",
  ACTIVE: "Active",
  RELEASE_SCHEDULED: "Release scheduled",
  RELEASED: "Released",
};

const TREND_LABEL: Record<string, string> = {
  improving: "↑ Improving",
  declining: "↓ Declining",
  stable: "→ Stable",
  no_data: "No data",
};

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "projects", label: "Projects" },
  { key: "performance", label: "Performance" },
  { key: "access", label: "Access" },
  { key: "history", label: "History" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const RESOURCE_FEEDBACK_KEYS = ["removed", "moved", "assigned", "tlChanged", "releaseScheduled", "releaseCancelled", "releaseChanged", "confirmAllocation", "confirmMove"] as const;

// A user's own AdminRole capabilities that normally grant org-wide default visibility -- the
// project-access override control is only meaningful (and only shown) for these.
const ORG_WIDE_DEFAULT_CAPABILITIES = ["canViewAllResources", "canManagePerformance"] as const;

const AUDIT_LABEL: Record<string, string> = {
  USER_CREATED: "Account created",
  USER_UPDATED: "Details changed",
  USER_SUSPENDED: "Suspended",
  USER_UNSUSPENDED: "Unsuspended",
  USER_DEACTIVATED: "Removed",
  USER_REACTIVATED: "Reactivated",
  PASSWORD_RESET: "Password reset",
  USER_PROJECT_SCOPE_CHANGED: "Project access changed",
  LEAVE_RECORDED: "Leave recorded on behalf",
  LEAVE_CANCELLED: "Leave cancelled",
};

function FieldRow({
  label,
  value,
  editor,
}: {
  label: string;
  value: React.ReactNode;
  editor?: React.ReactNode;
}) {
  return (
    <div className="border-b border-slate-100 py-3 last:border-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
            <div className="mt-0.5 text-sm text-ink">{value}</div>
          </div>
          {editor && <span className="shrink-0 text-xs font-medium text-primary group-open:hidden">Edit</span>}
        </summary>
        {editor && <div className="mt-2">{editor}</div>}
      </details>
    </div>
  );
}

function Missing({ children }: { children: React.ReactNode }) {
  return <span className="text-amber-700">{children}</span>;
}

export default async function UserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<ResourceFeedbackParams & { passwordReset?: string; profileUpdated?: string; notice?: string; tab?: string }>;
}) {
  const currentUser = await requireAnyCapability(["canManageUsers", "canSuspendUsers", "canResetPasswords", "canManageAdminRoles", "canViewEmployeeProfiles"]);
  const showLevel = canViewStaffLevel(currentUser);
  const { userId: userIdParam } = await params;
  const sp = await searchParams;
  const { error, passwordReset, profileUpdated, notice } = sp;
  const userId = Number(userIdParam);
  const profileOnly = !["canManageUsers", "canSuspendUsers", "canResetPasswords", "canManageAdminRoles"].some(capability => hasCapability(currentUser, capability as "canManageUsers" | "canSuspendUsers" | "canResetPasswords" | "canManageAdminRoles"));
  if (profileOnly && !(await getAuthorizedEmployeeProfile(currentUser, userId))) return <NoAccess title="Employee profile unavailable" message="This employee does not exist or is outside your profile viewing permissions." />;
  if (!Number.isSafeInteger(userId) || userId <= 0) return <NoAccess title="Employee profile unavailable" />;

  const target = await withAutomaticRelations(await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true, department: { include: { unit: true } }, adminRole: true, reportsTo: { select: userRef } },
  }));
  if (!target) return <div className="p-8 text-slate-500">User not found.</div>;

  const canManageUsers = hasCapability(currentUser, "canManageUsers");
  const actorIsSuperAdmin = isSuperAdmin(currentUser);
  const protectedAccount = target.isSuperAdmin || (target.isAdmin && target.roleId === null);
  const canChangeAccount = !protectedAccount || actorIsSuperAdmin;
  const capabilities = {
    canManageUsers,
    canSuspendUsers: hasCapability(currentUser, "canSuspendUsers") && canChangeAccount && target.id !== currentUser.id,
    canResetPasswords: hasCapability(currentUser, "canResetPasswords") && canChangeAccount && (actorIsSuperAdmin || !target.isAdmin || target.id === currentUser.id),
    canManageAdminRoles: hasCapability(currentUser, "canManageAdminRoles"),
  };
  const canManageAccount = canManageUsers && canChangeAccount;
  const canRemoveAccount = canManageAccount && target.id !== currentUser.id;
  const canSeeHistory = !profileOnly && (canManageUsers || hasCapability(currentUser, "canViewAuditLog"));
  const canSeeAccess = canManageUsers || capabilities.canManageAdminRoles;
  const allowedTabs = TABS.filter(t =>
    (t.key !== "performance" || (SCORING_ENABLED && !profileOnly)) &&
    (t.key !== "access" || canSeeAccess) &&
    (t.key !== "history" || canSeeHistory));
  const hasResourceFeedback = RESOURCE_FEEDBACK_KEYS.some((key) => sp[key]);
  const requestedTab = allowedTabs.find(t => t.key === sp.tab)?.key;
  const tab: TabKey = requestedTab ?? (hasResourceFeedback ? "projects" : "overview");
  const base = `/admin/users/${userId}`;
  const returnTo = `${base}?tab=${tab}`;
  const resourceReturnTo = base;
  const canAssign = hasCapability(currentUser, "canAssignResources");
  const canRelease = hasCapability(currentUser, "canScheduleRelease");
  const canMove = canAssign && canRelease;
  const canEdit = canManageUsers && !protectedAccount;
  const hasOrgWideDefaultCapability = ORG_WIDE_DEFAULT_CAPABILITIES.some((cap) => target.role?.[cap] === true);
  const canEditProjectScope = canManageAccount && hasOrgWideDefaultCapability;
  const hasAccountActions = target.isActive ? capabilities.canSuspendUsers || canRemoveAccount : canManageAccount;
  const isLive = target.isActive && !target.isSuspended;

  // Always needed for the header/overview.
  const [directReports, chain, descendants, relations] = await Promise.all([
    getDirectReports(userId),
    getApprovalChain(userId),
    getAllDescendants(userId),
    getUserProjectRelations(userId),
  ]);
  const currentProjectCount = relations.filter((r) => r.relation === "RESOURCE" && !r.ended && r.status !== "RELEASED").length;
  const flags = attentionFlags({
    isActive: target.isActive,
    isSuspended: target.isSuspended,
    isTopOfHierarchy: target.role?.isTopOfHierarchy ?? true,
    reportsToId: target.reportsToId,
    departmentId: target.departmentId,
    currentProjectCount,
    requiresProject: requiresProject(target.department?.name, target.department?.kind),
  });

  // The tab-specific lookups are independent, so they run together instead of one after another.
  const [departments, roles, managerCandidates, performanceResult, manageContext, allProjects, scopeOverride, auditRows, liveAllocation] = await Promise.all([
    tab === "overview" && canEdit ? prisma.department.findMany({ orderBy: { name: "asc" } }) : [],
    canEdit ? prisma.role.findMany({ orderBy: { name: "asc" } }) : [],
    tab === "overview" && canEdit && target.role && !target.role.isTopOfHierarchy
      ? withAutomaticRelations(prisma.user.findMany({ where: { isActive: true, roleId: { not: null } }, select: userRef, orderBy: { fullName: "asc" } }))
      : [],
    tab === "performance" ? available(() => getAuthorizedPerformanceSummary(currentUser, userId), "Performance data could not be loaded.") : null,
    tab === "projects" && target.isActive && (canAssign || canRelease) ? getResourceManageContext(userId) : null,
    tab === "access" && canEditProjectScope ? withAutomaticRelations(prisma.project.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, projectCode: true } })) : [],
    tab === "access" && canEditProjectScope ? getUserProjectScopeOverride(userId) : null,
    tab === "history" && canSeeHistory
      ? prisma.auditLog.findMany({ where: { targetUserId: userId }, include: { actor: { select: { fullName: true } } }, orderBy: { createdAt: "desc" }, take: 60 })
      : [],
    getLiveAllocation(target.id),
  ]);
  const excluded = new Set([userId, ...descendants.map((d) => d.id)]);
  const performanceSummary = performanceResult && performanceResult.status === "AVAILABLE" ? performanceResult.data : null;
  const assignableRoles = roles.filter(role => canAssignStaffRole(currentUser, role));

  const statusLabel = !target.isActive ? "Removed" : target.isSuspended ? "Suspended" : "Active";
  const heroStyle = toneOf(target.department?.unit?.tone ?? "gray");

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <Link href={profileOnly ? `/resources/${userId}` : "/admin/users"} className="text-sm font-medium text-primary hover:underline">
        &larr; {profileOnly ? "Resource allocation" : "Employees"}
      </Link>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
      {passwordReset && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Password reset.</div>}
      {profileUpdated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Profile updated.</div>}
      <div className="mt-4">
        <ResourceFeedback sp={sp} userName={target.fullName} returnTo={resourceReturnTo} actorId={currentUser.id} canAssign={canAssign} canConfirmMove={canMove || hasCapability(currentUser, "canEditAssignment")} showError={false} />
      </div>

      {/* Header */}
      <div className={`mt-4 flex flex-wrap items-center gap-4 rounded-3xl p-5 shadow-[var(--shadow-card)] ${heroStyle.tile}`}>
        <Avatar name={target.fullName} size={64} imageUrl={avatarUrl(target)} />
        <div className="min-w-[calc(100%-5rem)] flex-1 sm:min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className={`text-3xl font-bold ${heroStyle.text}`}>{target.fullName}</h1>
            <Badge variant={!target.isActive ? "neutral" : target.isSuspended ? "warning" : "success"}>{statusLabel}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {target.role?.name ?? target.jobTitle ?? accountLabel(target)}
            {target.department && <span> &middot; {target.department.name}</span>}
            {showLevel && target.role && <span> &middot; Employee role: {target.role.name}</span>}
          </p>
        </div>
        <div className="flex items-start gap-3">
          {isLive && canManageLeave(currentUser) && (
            <Link href={`/leave/manage/${target.id}`} className={buttonClass({ variant: "outline" })} data-testid="record-leave">Record leave</Link>
          )}
          {capabilities.canResetPasswords && (
            <div className="rounded-lg border border-slate-200 bg-surface px-3 py-1.5">
              <ResetPasswordControl userId={target.id} resetPasswordAction={resetPasswordAction} returnTo={returnTo} />
            </div>
          )}
          {(hasAccountActions || canSeeHistory) && (
            <details className="relative">
              <summary className={`${buttonClass({ variant: "outline" })} cursor-pointer list-none`}>More &#9662;</summary>
              <div className="absolute right-0 z-20 mt-1 w-44 space-y-2 rounded-xl border border-slate-200 bg-surface p-3 shadow-lg">
                {!target.isActive ? (
                  canManageAccount && (
                    <form action={reactivateUserAction}>
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <button type="submit" className="text-xs font-medium text-primary hover:underline">Reactivate</button>
                    </form>
                  )
                ) : (
                  <>
                    {capabilities.canSuspendUsers && (
                      <SuspendControl userId={target.id} isSuspended={target.isSuspended} suspendUserAction={suspendUserAction} unsuspendUserAction={unsuspendUserAction} returnTo={returnTo} />
                    )}
                    {canRemoveAccount && (
                      <RemoveControl userId={target.id} fullName={target.fullName} deactivateUserAction={deactivateUserAction} returnTo={returnTo} />
                    )}
                  </>
                )}
                {canSeeHistory && <Link href={`${base}?tab=history`} className="block text-xs font-medium text-slate-600 hover:underline">View history</Link>}
              </div>
            </details>
          )}
        </div>
      </div>

      {canEdit && (
        <Card className="mt-4" data-testid="employee-staff-role-editor">
          <details>
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
              <span><span className="block text-xs font-medium text-slate-500">Employee role</span><span className="mt-1 block text-sm font-semibold text-ink">{target.role?.name ?? "Not assigned"}</span></span>
              <span className={buttonClass({ variant: "outline" })}>Change employee role</span>
            </summary>
            <form action={updateUserFieldAction} className="mt-4 border-t border-slate-100 pt-4">
              <input type="hidden" name="userId" value={target.id} />
              <input type="hidden" name="field" value="roleId" />
              <input type="hidden" name="returnTo" value={returnTo} />
              <label htmlFor="employee-staff-role" className="mb-2 block text-sm font-medium text-ink">New employee role</label>
              <div className="flex flex-wrap items-center gap-3">
                <select id="employee-staff-role" name="value" required defaultValue={String(target.roleId ?? "")} className="min-h-11 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink sm:max-w-md">
                  <option value="" disabled>Choose an employee role</option>
                  {sortStaffRoles(assignableRoles).map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select>
                <Button type="submit">Save employee role</Button>
              </div>
              <p className="mt-3 text-xs text-slate-500">This updates their role and inherited permissions across the portal. Their department stays unchanged; a top-of-hierarchy role clears their reporting manager.</p>
            </form>
          </details>
        </Card>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="person-stats">
        <Stat label="Projects today" value={liveAllocation.projects} />
        <Stat label="Allocated today" value={`${liveAllocation.percent}%`} />
        <Stat label="Department" value={<span className="text-lg">{target.department?.name ?? "Department required"}</span>} />
        <Stat label="Reports to" value={<span className="text-lg">{target.reportsTo?.fullName ?? "Not set"}</span>} />
      </div>

      {/* Tabs */}
      <nav className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Person sections">
        {allowedTabs.map((t) => (
          <Link
            key={t.key}
            href={`${base}?tab=${t.key}`}
            aria-current={t.key === tab ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              t.key === tab ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-ink"
            }`}
          >
            {t.label}
            {t.key === "overview" && flags && (flags.noReportingLine || flags.noDepartment) && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" />}
          </Link>
        ))}
      </nav>

      {/* Overview */}
      {tab === "overview" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card>
            <h2 className="text-sm font-semibold text-ink">Details</h2>
            {target.isSuperAdmin && <p className="mt-1 text-xs text-slate-400">Super Admin accounts sit outside the reporting hierarchy, so these fields are read-only.</p>}
            <div className="mt-2">
              <FieldRow
                label="Job title"
                value={target.jobTitle ?? <span className="text-slate-400">Not set</span>}
                editor={
                  canEdit && (
                    <form action={updateUserFieldAction} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="jobTitle" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <input name="value" defaultValue={target.jobTitle ?? ""} placeholder="Shown to everyone" className="w-full rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm" />
                      <Button type="submit">Save</Button>
                    </form>
                  )
                }
              />
              <FieldRow
                label="Employee no."
                value={target.employeeNo ?? <span className="text-slate-400">Not set</span>}
                editor={
                  canEdit && (
                    <form action={updateUserFieldAction} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="employeeNo" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <input name="value" defaultValue={target.employeeNo ?? ""} placeholder="A1000" className="w-full rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm" />
                      <Button type="submit">Save</Button>
                    </form>
                  )
                }
              />
              <FieldRow
                label="Employment type"
                value={employmentTypeLabel(target.employmentType) ?? <span className="text-slate-400">Not set</span>}
                editor={
                  canEdit && (
                    <form action={updateUserFieldAction} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="employmentType" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SearchableSelect name="value" defaultValue={target.employmentType ?? ""} emptyOptionLabel="(none)" options={EMPLOYMENT_TYPES.map((t) => ({ value: t.value, label: t.label }))} className="w-full" />
                      <Button type="submit">Save</Button>
                    </form>
                  )
                }
              />
              <FieldRow
                label="Joining date"
                value={formatJoiningDate(target.joiningDate) ?? <span className="text-slate-400">Not set</span>}
                editor={
                  canEdit && (
                    <form action={updateUserFieldAction} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="joiningDate" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <input type="date" name="value" defaultValue={joiningDateInputValue(target.joiningDate)} className="w-full rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm" />
                      <Button type="submit">Save</Button>
                    </form>
                  )
                }
              />
              {isSuperAdmin(currentUser) && (
                <FieldRow
                  label="Grade (Super Admin only)"
                  value={target.grade ?? <span className="text-slate-400">Not set</span>}
                  editor={
                    canEdit && (
                      <form action={updateUserFieldAction} className="flex items-center gap-2">
                        <input type="hidden" name="userId" value={target.id} />
                        <input type="hidden" name="field" value="grade" />
                        <input type="hidden" name="returnTo" value={returnTo} />
                        <input name="value" defaultValue={target.grade ?? ""} placeholder="L5" className="w-full rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm" />
                        <Button type="submit">Save</Button>
                      </form>
                    )
                  }
                />
              )}
              <FieldRow
                label="Discipline"
                value={DISCIPLINES.find((d) => d.value === target.discipline)?.label ?? <span className="text-slate-400">Not set</span>}
                editor={
                  canEdit && (
                    <form action={updateUserFieldAction} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="discipline" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SearchableSelect name="value" defaultValue={target.discipline ?? ""} emptyOptionLabel="(none)" options={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))} className="w-full" />
                      <Button type="submit">Save</Button>
                    </form>
                  )
                }
              />
              <FieldRow
                label="Employee role"
                value={target.role?.name ?? <span className="text-slate-400">None (Super Admin)</span>}
                editor={
                  canEdit && (
                    <form action={updateUserFieldAction} className="space-y-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="roleId" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <div className="flex items-center gap-2">
                        <SearchableSelect name="value" defaultValue={String(target.roleId ?? "")} options={sortStaffRoles(assignableRoles).map((r) => ({ value: String(r.id), label: r.name }))} className="w-full" />
                        <Button type="submit">Save</Button>
                      </div>
                      <p className="text-xs text-slate-400">Changing the employee role changes inherited permissions. A top-of-hierarchy role clears their manager.</p>
                    </form>
                  )
                }
              />
              <FieldRow
                label="Department"
                value={target.department?.name ?? (flags?.noDepartment ? <Missing>Not set</Missing> : <span className="text-slate-400">Not set</span>)}
                editor={
                  canEdit &&
                  (target.role?.departmentId != null ? (
                    <p className="text-xs text-slate-500">Set by their level ({target.role.name}). Change the level to move them.</p>
                  ) : (
                    <form action={updateUserFieldAction} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="departmentId" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SearchableSelect name="value" defaultValue={String(target.departmentId ?? "")} emptyOptionLabel="Choose department" options={departments.map((d) => ({ value: String(d.id), label: d.name }))} className="w-full" />
                      <Button type="submit">Save</Button>
                    </form>
                  ))
                }
              />
              <FieldRow
                label="Reports to"
                value={
                  target.reportsTo ? (
                    <Link href={`/admin/users/${target.reportsTo.id}`} className="hover:underline">{target.reportsTo.fullName}</Link>
                  ) : target.role?.isTopOfHierarchy || target.isSuperAdmin ? (
                    <span className="text-slate-400">Top of hierarchy</span>
                  ) : (
                    <Missing>No reporting line</Missing>
                  )
                }
                editor={
                  canEdit && target.role && !target.role.isTopOfHierarchy && (
                    <form action={updateUserFieldAction} className="space-y-2">
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="field" value="reportsToId" />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <div className="flex items-center gap-2">
                        <SearchableSelect
                          name="value"
                          defaultValue={String(target.reportsToId ?? "")}
                          placeholder="Choose a manager"
                          options={managerCandidates.filter((u) => !excluded.has(u.id)).map((u) => ({ value: String(u.id), label: u.fullName }))}
                          className="w-full"
                        />
                        <Button type="submit">Save</Button>
                      </div>
                      {directReports.length > 0 && (
                        <p className="text-xs text-slate-500">
                          {directReports.length} {directReports.length === 1 ? "person reports" : "people report"} to {target.fullName}; they stay with them and move up the chain too.
                        </p>
                      )}
                    </form>
                  )
                }
              />
              <FieldRow label="Email" value={target.email ?? <span className="text-slate-400">Not set</span>} />
              <FieldRow label="Username" value={<span className="font-mono text-xs">{target.username}</span>} />
            </div>
          </Card>

          <div className="space-y-6">
            <Card>
              <h2 className="text-sm font-semibold text-ink">Reporting chain</h2>
              {chain.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Nobody above {target.fullName.split(" ")[0]}.</p>
              ) : (
                <ol className="mt-2 space-y-1.5 text-sm">
                  <li className="font-medium text-ink">{target.fullName}</li>
                  {chain.map((m) => (
                    <li key={m.id} className="pl-3 text-slate-600">
                      <span className="mr-1.5 text-slate-300">&#8627;</span>
                      <Link href={`/admin/users/${m.id}`} className="hover:underline">{m.fullName}</Link>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-3 text-xs text-slate-400">
                {descendants.length === 0
                  ? "No one reports to them."
                  : `${directReports.length} direct ${directReports.length === 1 ? "report" : "reports"}, ${descendants.length} in their whole team. Reporting follows this chain.`}
              </p>
            </Card>

            {directReports.length > 0 && (
              <Card>
                <h2 className="text-sm font-semibold text-ink">Direct reports</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  {directReports.map((r) => (
                    <li key={r.id}>
                      <Link href={`/admin/users/${r.id}`} className="text-slate-700 hover:underline">{r.fullName}</Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {isLive && flags && (flags.noReportingLine || flags.noDepartment || flags.notOnProject) && (
              <Card className="border-amber-200 bg-amber-50/60">
                <h2 className="text-sm font-semibold text-amber-800">Needs attention</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
                  {flags.noReportingLine && <li>No reporting manager assigned.</li>}
                  {flags.noDepartment && <li>No department set.</li>}
                  {flags.notOnProject && <li>Not on any project right now.</li>}
                </ul>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Projects */}
      {tab === "projects" && (
        <div className="mt-6">
          {manageContext && (
            <ResourceActions userId={userId} userName={target.fullName} returnTo={resourceReturnTo} context={manageContext} canAssign={canAssign} canRelease={canRelease} canMove={canMove} />
          )}
          <Card className="mt-6 overflow-x-auto p-0">
            <h2 className="px-5 pt-4 text-sm font-semibold text-ink">Projects — current, upcoming and previous</h2>
            <p className="px-5 pt-1 text-xs text-slate-400">Current assignments, future bookings, and projects they were released from. Upcoming assignments do not count toward today&apos;s allocation.</p>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-5 py-3">Project</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3 text-center">Allocation</th>
                  <th className="px-5 py-3">Start</th>
                  <th className="px-5 py-3">Release</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {relations.map((r, i) => (
                  <Fragment key={`${r.projectId}-${r.relation}-${i}`}>
                    {r.ended && (i === 0 || !relations[i - 1].ended) && (
                      <tr className="bg-slate-50" data-testid="user-projects-past-heading"><td colSpan={6} className="px-5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Previously assigned</td></tr>
                    )}
                    <tr className={`border-b border-slate-50 last:border-0 ${r.ended ? "text-slate-400" : ""}`} data-ended={r.ended ? "true" : "false"}>
                      <td className="px-5 py-3 font-medium text-ink">
                        <Link href={`/admin/projects/${r.projectId}`} className="hover:underline">{r.projectName}</Link>{" "}
                        <span className="font-mono text-xs text-slate-400">{r.projectCode}</span>
                      </td>
                      <td className="px-5 py-3 text-slate-500">{RELATION_LABEL[r.relation]}</td>
                      <td className="px-5 py-3 text-center">{r.allocationPercentage !== null ? `${r.allocationPercentage}%` : "—"}</td>
                      <td className="px-5 py-3 text-slate-500">{r.startDate ? r.startDate.toLocaleDateString() : "—"}</td>
                      <td className="px-5 py-3 text-slate-500">
                        {r.ended && r.actualReleaseDate ? `Left ${r.actualReleaseDate.toLocaleDateString()}` : r.plannedReleaseDate ? r.plannedReleaseDate.toLocaleDateString() : "—"}
                      </td>
                      <td className="px-5 py-3 text-slate-500">{r.status ? (ASSIGNMENT_STATUS_LABEL[r.status] ?? r.status) : "Current"}</td>
                    </tr>
                  </Fragment>
                ))}
                {relations.length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">{flags && !requiresProject(target.department?.name, target.department?.kind) ? "No project relationships. Projects are optional outside the Project Delivery department." : "No project relationships. This person is on the bench."}</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* Performance */}
      {tab === "performance" && (
        <div className="mt-6">
          {performanceSummary ? (
            <Card>
              <h2 className="text-sm font-semibold text-ink">KPIs</h2>
              <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-400">Current Score</p>
                  <p className="text-lg font-bold text-ink">{performanceSummary.currentScore ?? "—"}%</p>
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
          ) : (
            <Card>
              <p className="text-sm text-slate-500">
                {performanceResult && performanceResult.status !== "AVAILABLE"
                  ? "Performance data could not be loaded right now."
                  : "You don't have access to this person's performance, or there is nothing to show yet."}
              </p>
            </Card>
          )}
        </div>
      )}

      {/* Access */}
      {tab === "access" && (
        <div className="mt-6 space-y-6">
          <Card>
            <h2 className="text-sm font-semibold text-ink">What they can do</h2>
            {target.isSuperAdmin ? (
              <p className="mt-2 text-sm text-slate-600">Super Admin — everything in the XD Resource Portal, including managing other admins.</p>
            ) : target.role ? (
              <div className="mt-2 space-y-3">
                <p className="text-sm text-slate-600">
                  Employee role <span className="font-medium text-ink">{target.role.name}</span> grants:
                </p>
                {describeCapabilities(target.role).map((group) => (
                  <div key={group.title}>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{group.title}</p>
                    <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-sm text-slate-700 sm:grid-cols-2">
                      {group.items.map((item) => (
                        <li key={item}>&#10003; {item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                Standard access — sees their own work, plus their team&apos;s where they lead projects or have reports. No admin screens.
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4">
              {target.isSuperAdmin && actorIsSuperAdmin && target.id !== currentUser.id && (
                <AdminAccessToggle userId={target.id} isAdmin={target.isAdmin} updateSuperAdminAccessAction={updateSuperAdminAccessAction} label="Super Admin" returnTo={returnTo} />
              )}
              {!target.isSuperAdmin && capabilities.canManageAdminRoles && <Link href={`/admin/roles?role=${target.roleId}`} className={buttonClass({ variant: "outline" })}>Edit employee role permissions</Link>}
            </div>
          </Card>

          {canEditProjectScope && (
            <Card>
              <h2 className="text-sm font-semibold text-ink">Project access</h2>
              <p className="mt-1 text-xs text-slate-400">
                This person&apos;s employee role normally sees every project org-wide. Tick specific project(s) to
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

          {canManageAccount && (
            <Card>
              <h2 className="text-sm font-semibold text-ink">Contact & picture</h2>
              <div className="mt-2">
                <ProfileEditControl user={target} updateUserProfileAction={updateUserProfileAction} returnTo={returnTo} />
              </div>
            </Card>
          )}

          {hasAccountActions && (
            <div id="danger"><Card className="border-rose-200">
              <h2 className="text-sm font-semibold text-rose-700">Danger zone</h2>
              <p className="mt-1 text-xs text-slate-500">
                Suspending blocks sign-in and can be undone any time. Removing hides them from the roster; you can reactivate them later.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-5">
                {!target.isActive ? (
                  canManageAccount && (
                    <form action={reactivateUserAction}>
                      <input type="hidden" name="userId" value={target.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <button type="submit" className={buttonClass({ variant: "outline" })}>Reactivate</button>
                    </form>
                  )
                ) : (
                  <>
                    {capabilities.canSuspendUsers && (
                      <SuspendControl userId={target.id} isSuspended={target.isSuspended} suspendUserAction={suspendUserAction} unsuspendUserAction={unsuspendUserAction} returnTo={returnTo} />
                    )}
                    {canRemoveAccount && (
                      <RemoveControl userId={target.id} fullName={target.fullName} deactivateUserAction={deactivateUserAction} returnTo={returnTo} />
                    )}
                  </>
                )}
              </div>
            </Card></div>
          )}
        </div>
      )}

      {/* History */}
      {tab === "history" && canSeeHistory && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-ink">History</h2>
          {auditRows.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Nothing recorded yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {auditRows.map((row) => (
                <li key={row.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-ink">{AUDIT_LABEL[row.action] ?? row.action.replaceAll("_", " ").toLowerCase()}</p>
                    <p className="text-xs text-slate-400">{row.createdAt.toLocaleString()}</p>
                  </div>
                  {row.details && <p className="mt-0.5 text-sm text-slate-600">{row.details}</p>}
                  <p className="mt-0.5 text-xs text-slate-400">by {row.actor?.fullName ?? "system"}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
