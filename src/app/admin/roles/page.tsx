import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createRoleAction, deleteRoleAction, updateRoleAction } from "./actions";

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
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Roles</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Roles are fully configurable. Capability flags control what a role can do — nothing here is
        hardcoded.
      </p>

      {error && (
        <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-neutral-900">Add role</h2>
        <form
          action={createRoleAction}
          className="mt-3 flex flex-wrap items-center gap-4 rounded-lg border border-neutral-200 bg-white p-4"
        >
          <input
            name="name"
            placeholder="Role name"
            required
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          />
          <FlagCheckbox name="isTopOfHierarchy" label="Top of hierarchy (no manager, never scored)" />
          <FlagCheckbox name="seesFullOverview" label="Sees Full Overview" />
          <FlagCheckbox name="warningPolicyApplies" label="Warning policy applies" />
          <button
            type="submit"
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Create role
          </button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-neutral-900">All roles</h2>
        <div className="mt-3 space-y-3">
          {roles.map((role) => (
            <form
              key={role.id}
              action={updateRoleAction}
              className="flex flex-wrap items-center gap-4 rounded-lg border border-neutral-200 bg-white p-4"
            >
              <input type="hidden" name="roleId" value={role.id} />
              <input
                name="name"
                defaultValue={role.name}
                required
                className="w-40 rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
              />
              <FlagCheckbox
                name="isTopOfHierarchy"
                label="Top of hierarchy"
                defaultChecked={role.isTopOfHierarchy}
              />
              <FlagCheckbox
                name="seesFullOverview"
                label="Sees Full Overview"
                defaultChecked={role.seesFullOverview}
              />
              <FlagCheckbox
                name="warningPolicyApplies"
                label="Warning policy applies"
                defaultChecked={role.warningPolicyApplies}
              />
              <span className="text-xs text-neutral-400">{role._count.users} active user(s)</span>
              <div className="ml-auto flex items-center gap-3">
                <button type="submit" className="text-xs text-neutral-900 underline">
                  Save
                </button>
                <button
                  type="submit"
                  formAction={deleteRoleAction}
                  className="text-xs text-red-600 underline hover:text-red-800"
                >
                  Delete
                </button>
              </div>
            </form>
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
    <label className="flex items-center gap-1.5 text-xs text-neutral-700">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      {label}
    </label>
  );
}
