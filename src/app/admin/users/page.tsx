import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  createUserAction,
  deactivateUserAction,
  reactivateUserAction,
  updateUserAction,
} from "./actions";

const ROLE_LABELS: Record<string, string> = {
  DELIVERY_HEAD: "Delivery Head",
  DEV_MANAGER: "Dev Manager",
  TEAM_LEAD: "Team Lead",
  DEVELOPER: "Developer",
};

const EDITABLE_ROLES = ["DEV_MANAGER", "TEAM_LEAD", "DEVELOPER"] as const;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();
  const { error } = await searchParams;

  const [users, designations] = await Promise.all([
    prisma.user.findMany({ orderBy: [{ isActive: "desc" }, { fullName: "asc" }] }),
    prisma.designation.findMany({ orderBy: { name: "asc" } }),
  ]);

  const usersById = new Map(users.map((u) => [u.id, u]));
  const activeManagerCandidates = users.filter((u) => u.isActive);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Users &amp; hierarchy</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Add users, change role/designation/manager, or remove someone from the org.
      </p>

      {error && (
        <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-neutral-900">Add user</h2>
        <form action={createUserAction} className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-neutral-200 bg-white p-4 md:grid-cols-6">
          <input
            name="fullName"
            placeholder="Full name"
            required
            className="col-span-2 rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          />
          <input
            name="username"
            placeholder="Username"
            required
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          />
          <input
            name="password"
            type="password"
            placeholder="Password"
            required
            minLength={8}
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          />
          <select name="role" required defaultValue="" className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm">
            <option value="" disabled>
              Role
            </option>
            {EDITABLE_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <select
            name="designationId"
            required
            defaultValue=""
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          >
            <option value="" disabled>
              Designation
            </option>
            {designations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            name="reportsToId"
            required
            defaultValue=""
            className="col-span-2 rounded-md border border-neutral-300 px-2 py-1.5 text-sm md:col-span-1"
          >
            <option value="" disabled>
              Reports to
            </option>
            {activeManagerCandidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="col-span-2 rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-800 md:col-span-1"
          >
            Add
          </button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-neutral-900">All users</h2>
        <div className="mt-3 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Username</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Designation</th>
                <th className="px-3 py-2">Reports to</th>
                <th className="px-3 py-2">Admin</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isDeliveryHead = u.role === "DELIVERY_HEAD";
                return (
                  <tr key={u.id} className={`border-b border-neutral-100 align-top ${!u.isActive ? "opacity-50" : ""}`}>
                    <td className="px-3 py-2 font-medium text-neutral-900">{u.fullName}</td>
                    <td className="px-3 py-2 text-neutral-600">{u.username}</td>
                    {isDeliveryHead || !u.isActive ? (
                      <>
                        <td className="px-3 py-2 text-neutral-600">{ROLE_LABELS[u.role]}</td>
                        <td className="px-3 py-2 text-neutral-600">
                          {designations.find((d) => d.id === u.designationId)?.name ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-neutral-600">
                          {u.reportsToId ? usersById.get(u.reportsToId)?.fullName ?? "—" : "—"}
                        </td>
                        <td className="px-3 py-2 text-neutral-600">{u.isAdmin ? "Yes" : "No"}</td>
                        <td className="px-3 py-2 text-neutral-600">{u.isActive ? "Active" : "Removed"}</td>
                        <td className="px-3 py-2">
                          {!u.isActive && (
                            <form action={reactivateUserAction}>
                              <input type="hidden" name="userId" value={u.id} />
                              <button type="submit" className="text-xs text-neutral-600 underline hover:text-neutral-900">
                                Reactivate
                              </button>
                            </form>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2">
                          <form
                            id={`edit-${u.id}`}
                            action={updateUserAction}
                            className="flex flex-col gap-1"
                          >
                            <input type="hidden" name="userId" value={u.id} />
                            <select name="role" defaultValue={u.role} className="rounded-md border border-neutral-300 px-1.5 py-1 text-xs">
                              {EDITABLE_ROLES.map((role) => (
                                <option key={role} value={role}>
                                  {ROLE_LABELS[role]}
                                </option>
                              ))}
                            </select>
                          </form>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            form={`edit-${u.id}`}
                            name="designationId"
                            defaultValue={u.designationId ?? ""}
                            className="rounded-md border border-neutral-300 px-1.5 py-1 text-xs"
                          >
                            {designations.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            form={`edit-${u.id}`}
                            name="reportsToId"
                            defaultValue={u.reportsToId ?? ""}
                            className="rounded-md border border-neutral-300 px-1.5 py-1 text-xs"
                          >
                            {activeManagerCandidates
                              .filter((m) => m.id !== u.id)
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.fullName}
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            form={`edit-${u.id}`}
                            type="checkbox"
                            name="isAdmin"
                            defaultChecked={u.isAdmin}
                          />
                        </td>
                        <td className="px-3 py-2 text-neutral-600">Active</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-1">
                            <button
                              form={`edit-${u.id}`}
                              type="submit"
                              className="text-xs text-neutral-900 underline"
                            >
                              Save
                            </button>
                            <form action={deactivateUserAction}>
                              <input type="hidden" name="userId" value={u.id} />
                              <button type="submit" className="text-xs text-red-600 underline hover:text-red-800">
                                Remove
                              </button>
                            </form>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
