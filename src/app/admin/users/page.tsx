import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  createUserAction,
  deactivateUserAction,
  reactivateUserAction,
  resetPasswordAction,
  updateSuperAdminAction,
  updateUserAction,
  updateUserProfileAction,
} from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import { avatarUrl } from "@/lib/avatarUrl";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; passwordReset?: string; profileUpdated?: string }>;
}) {
  await requireAdmin();
  const { error, passwordReset, profileUpdated } = await searchParams;

  const [users, designations, roles] = await Promise.all([
    prisma.user.findMany({ include: { role: true }, orderBy: [{ isActive: "desc" }, { fullName: "asc" }] }),
    prisma.designation.findMany({ orderBy: { name: "asc" } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
  ]);

  const usersById = new Map(users.map((u) => [u.id, u]));
  const activeManagerCandidates = users.filter((u) => u.isActive && u.roleId !== null);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Users &amp; hierarchy</h1>
      <p className="mt-1 text-sm text-slate-500">
        Add users, change role/designation/manager, or remove someone from the org.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {passwordReset && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Password reset.
        </div>
      )}
      {profileUpdated && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Profile updated.
        </div>
      )}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Add user</h2>
        <Card className="mt-3">
          <form action={createUserAction} className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <input
              name="fullName"
              placeholder="Full name"
              required
              className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <input
              name="username"
              placeholder="Username"
              required
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <input
              name="email"
              type="email"
              placeholder="Email (optional)"
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <input
              name="password"
              type="password"
              placeholder="Password"
              required
              minLength={8}
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <select
              name="roleId"
              required
              defaultValue=""
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="" disabled>
                Role
              </option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                  {role.isTopOfHierarchy ? " (no manager)" : ""}
                </option>
              ))}
            </select>
            <select
              name="designationId"
              required
              defaultValue=""
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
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
              defaultValue=""
              className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm md:col-span-1"
            >
              <option value="">Reports to (blank if top of hierarchy)</option>
              {activeManagerCandidates.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
            <Button type="submit" className="col-span-2 justify-center md:col-span-1">
              Add
            </Button>
          </form>
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-[#16213e]">All users</h2>
        <Card className="mt-3 overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Reports to</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSuperAdmin = u.roleId === null;
                const readOnly = !u.isActive;

                return (
                  <tr
                    key={u.id}
                    className={`border-b border-slate-50 align-top last:border-0 ${!u.isActive ? "opacity-50" : ""}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u.fullName} size={28} imageUrl={avatarUrl(u)} />
                        <span className="font-medium text-[#16213e]">{u.fullName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{u.username}</td>

                    {readOnly ? (
                      <>
                        <td className="px-4 py-3 text-slate-500">{u.role?.name ?? "Super Admin"}</td>
                        <td className="px-4 py-3 text-slate-500">
                          {designations.find((d) => d.id === u.designationId)?.name ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {u.reportsToId ? usersById.get(u.reportsToId)?.fullName ?? "—" : "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{u.isAdmin ? "Yes" : "No"}</td>
                        <td className="px-4 py-3">
                          <Badge variant="neutral">Removed</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <form action={reactivateUserAction}>
                            <input type="hidden" name="userId" value={u.id} />
                            <button type="submit" className="text-xs font-medium text-sky-600 hover:text-sky-800">
                              Reactivate
                            </button>
                          </form>
                        </td>
                      </>
                    ) : isSuperAdmin ? (
                      <>
                        <td className="px-4 py-3 text-slate-500">Super Admin</td>
                        <td className="px-4 py-3 text-slate-500">—</td>
                        <td className="px-4 py-3 text-slate-500">—</td>
                        <td className="px-4 py-3">
                          <form id={`superadmin-${u.id}`} action={updateSuperAdminAction}>
                            <input type="hidden" name="userId" value={u.id} />
                            <input type="checkbox" name="isAdmin" defaultChecked={u.isAdmin} />
                          </form>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="success">Active</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <button
                              form={`superadmin-${u.id}`}
                              type="submit"
                              className="text-xs font-medium text-[#16213e] hover:underline"
                            >
                              Save
                            </button>
                            <ProfileEditControl user={u} />
                            <ResetPasswordControl userId={u.id} />
                            <form action={deactivateUserAction}>
                              <input type="hidden" name="userId" value={u.id} />
                              <button type="submit" className="text-xs font-medium text-rose-600 hover:text-rose-800">
                                Remove
                              </button>
                            </form>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3">
                          <form
                            id={`edit-${u.id}`}
                            action={updateUserAction}
                            className="flex flex-col gap-1"
                          >
                            <input type="hidden" name="userId" value={u.id} />
                            <select
                              name="roleId"
                              defaultValue={u.roleId ?? ""}
                              className="rounded-full border border-slate-200 px-2 py-1 text-xs"
                            >
                              {roles.map((role) => (
                                <option key={role.id} value={role.id}>
                                  {role.name}
                                </option>
                              ))}
                            </select>
                          </form>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            form={`edit-${u.id}`}
                            name="designationId"
                            defaultValue={u.designationId ?? ""}
                            className="rounded-full border border-slate-200 px-2 py-1 text-xs"
                          >
                            {designations.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            form={`edit-${u.id}`}
                            name="reportsToId"
                            defaultValue={u.reportsToId ?? ""}
                            className="rounded-full border border-slate-200 px-2 py-1 text-xs"
                          >
                            <option value="">(none — top of hierarchy)</option>
                            {activeManagerCandidates
                              .filter((m) => m.id !== u.id)
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.fullName}
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            form={`edit-${u.id}`}
                            type="checkbox"
                            name="isAdmin"
                            defaultChecked={u.isAdmin}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="success">Active</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <button
                              form={`edit-${u.id}`}
                              type="submit"
                              className="text-xs font-medium text-[#16213e] hover:underline"
                            >
                              Save
                            </button>
                            <ProfileEditControl user={u} />
                            <ResetPasswordControl userId={u.id} />
                            <form action={deactivateUserAction}>
                              <input type="hidden" name="userId" value={u.id} />
                              <button type="submit" className="text-xs font-medium text-rose-600 hover:text-rose-800">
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
        </Card>
      </section>
    </div>
  );
}

function ProfileEditControl({
  user,
}: {
  user: { id: number; email: string | null; phoneNumber: string | null; profileImageMimeType: string | null };
}) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
        Edit profile
      </summary>
      <form
        action={updateUserProfileAction}
        className="mt-2 flex w-44 flex-col gap-1.5 rounded-xl bg-slate-50 p-2"
      >
        <input type="hidden" name="userId" value={user.id} />
        <input
          name="email"
          type="email"
          placeholder="Email address"
          defaultValue={user.email ?? ""}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="phoneNumber"
          type="tel"
          placeholder="Phone number"
          defaultValue={user.phoneNumber ?? ""}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          className="text-[11px] text-slate-500"
        />
        {user.profileImageMimeType && (
          <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <input type="checkbox" name="removeImage" />
            Remove current picture
          </label>
        )}
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-2.5 py-1 text-xs font-medium text-white"
        >
          Save profile
        </button>
      </form>
    </details>
  );
}

function ResetPasswordControl({ userId }: { userId: number }) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
        Reset password
      </summary>
      <form
        action={resetPasswordAction}
        className="mt-2 flex w-40 flex-col gap-1.5 rounded-xl bg-slate-50 p-2"
      >
        <input type="hidden" name="userId" value={userId} />
        <input
          name="password"
          type="password"
          placeholder="New password"
          required
          minLength={8}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="confirmPassword"
          type="password"
          placeholder="Confirm password"
          required
          minLength={8}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-2.5 py-1 text-xs font-medium text-white"
        >
          Set password
        </button>
      </form>
    </details>
  );
}
