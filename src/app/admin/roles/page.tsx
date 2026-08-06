import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createRoleAction, deleteRoleAction, updateRoleAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();
  const { error } = await searchParams;

  const roles = await prisma.role.findMany({
    include: { _count: { select: { users: { where: { isActive: true } } } } },
    orderBy: { name: "asc" },
  });

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Roles</h1>
      <p className="mt-1 text-sm text-slate-500">
        Roles are fully configurable. Capability flags control what a role can do — nothing here is
        hardcoded. Anyone with direct reports automatically gets a team Dashboard, regardless of role.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Add role</h2>
        <Card className="mt-3">
          <form action={createRoleAction} className="flex flex-wrap items-center gap-4">
            <input
              name="name"
              placeholder="Role name"
              required
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <FlagCheckbox
              name="isTopOfHierarchy"
              label="Top of hierarchy (no manager, never scored, sees whole org)"
            />
            <FlagCheckbox name="warningPolicyApplies" label="Warning policy applies" />
            <Button type="submit">Create role</Button>
          </form>
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-[#16213e]">All roles</h2>
        <div className="mt-3 space-y-3">
          {roles.map((role) => (
            <Card key={role.id}>
              <form action={updateRoleAction} className="flex flex-wrap items-center gap-4">
                <input type="hidden" name="roleId" value={role.id} />
                <input
                  name="name"
                  defaultValue={role.name}
                  required
                  className="w-40 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
                />
                <FlagCheckbox
                  name="isTopOfHierarchy"
                  label="Top of hierarchy"
                  defaultChecked={role.isTopOfHierarchy}
                />
                <FlagCheckbox
                  name="warningPolicyApplies"
                  label="Warning policy applies"
                  defaultChecked={role.warningPolicyApplies}
                />
                <span className="text-xs text-slate-400">{role._count.users} active user(s)</span>
                <div className="ml-auto flex items-center gap-3">
                  <button type="submit" className="text-xs font-medium text-[#16213e] hover:underline">
                    Save
                  </button>
                  <button
                    type="submit"
                    formAction={deleteRoleAction}
                    className="text-xs font-medium text-rose-600 hover:text-rose-800"
                  >
                    Delete
                  </button>
                </div>
              </form>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

function FlagCheckbox({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-600">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      {label}
    </label>
  );
}
