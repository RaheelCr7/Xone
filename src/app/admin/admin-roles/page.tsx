import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createAdminRoleAction, deleteAdminRoleAction, updateAdminRoleAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Toggle from "@/components/ui/Toggle";
import { CAPABILITY_KEYS } from "@/lib/capabilities";

const CAPABILITIES: { key: string; label: string; description: string }[] = CAPABILITY_KEYS.map((key) => ({
  key,
  label: key.replace(/^can/, "").replace(/([A-Z])/g, " $1").trim(),
  description: "Explicitly grants this capability.",
}));
/* const CAPABILITIES: { key: string; label: string; description: string }[] = [
  { key: "canManageUsers", label: "Manage users", description: "Add users, edit staff role/department/manager, edit profiles, remove/reactivate" },
  { key: "canSuspendUsers", label: "Suspend users", description: "Temporarily lock accounts out (reversible)" },
  { key: "canResetPasswords", label: "Reset passwords", description: "Set a new password for anyone" },
  { key: "canManageAdminRoles", label: "Manage Admin Roles", description: "Create/edit Admin Roles and assign them to users — sensitive" },
  { key: "canManageStaffRoles", label: "Manage staff roles", description: "Staff Roles & KPIs page" },
  { key: "canManageDepartments", label: "Manage departments", description: "Departments page" },
  { key: "canManageSettings", label: "Manage settings", description: "Scoring policy, email notifications, reminders" },
  { key: "canViewAuditLog", label: "View audit log", description: "See the full history of admin/scoring actions" },
]; */

export default async function AdminRolesConfigPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireCapability("canManageAdminRoles");
  const { error } = await searchParams;

  const adminRoles = await prisma.adminRole.findMany({
    include: { _count: { select: { users: { where: { isActive: true } } } } },
    orderBy: { name: "asc" },
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Admin Roles</h1>
      <p className="mt-1 text-sm text-slate-500">
        Configure exactly which admin-panel capabilities a role grants, then assign it to staff from
        Admin → Users &amp; hierarchy. Distinct from Staff Roles, which drive KPI scoring — this
        controls who can manage the application itself.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Add Admin Role</h2>
        <Card className="mt-3">
          <form action={createAdminRoleAction} className="space-y-4">
            <input
              name="name"
              placeholder="Admin Role name (e.g. “Support Admin”)"
              required
              className="w-full max-w-xs rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <CapabilityGrid />
            <Button type="submit">Create Admin Role</Button>
          </form>
        </Card>
      </section>

      <section className="mt-8 space-y-4">
        <h2 className="text-sm font-semibold text-[#16213e]">All Admin Roles</h2>
        {adminRoles.map((role) => (
          <Card key={role.id}>
            <form action={updateAdminRoleAction} className="space-y-4">
              <input type="hidden" name="adminRoleId" value={role.id} />
              <div className="flex flex-wrap items-center gap-4">
                <input
                  name="name"
                  defaultValue={role.name}
                  required
                  className="w-48 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium"
                />
                <span className="text-xs text-slate-400">{role._count.users} active user(s)</span>
                <div className="ml-auto flex items-center gap-3">
                  <button type="submit" className="text-xs font-medium text-[#16213e] hover:underline">
                    Save
                  </button>
                  <button
                    type="submit"
                    formAction={deleteAdminRoleAction}
                    className="text-xs font-medium text-rose-600 hover:text-rose-800"
                  >
                    Delete
                  </button>
                </div>
              </div>
              <CapabilityGrid
                values={Object.fromEntries(CAPABILITIES.map((c) => [c.key, role[c.key as keyof typeof role]]))}
              />
            </form>
          </Card>
        ))}
        {adminRoles.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">No Admin Roles yet.</p>
          </Card>
        )}
      </section>
    </div>
  );
}

function CapabilityGrid({ values }: { values?: Record<string, unknown> }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
      {CAPABILITIES.map((cap) => (
        <Toggle
          key={cap.key}
          name={cap.key}
          defaultChecked={values ? Boolean(values[cap.key]) : false}
          label={
            <span>
              <span className="block text-sm font-medium text-[#16213e]">{cap.label}</span>
              <span className="block text-xs text-slate-400">{cap.description}</span>
            </span>
          }
        />
      ))}
    </div>
  );
}
