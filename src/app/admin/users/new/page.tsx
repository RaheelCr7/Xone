import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { DISCIPLINES } from "@/lib/discipline";
import { prisma } from "@/lib/prisma";
import { createUserAction } from "../actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import SearchableSelect from "@/components/ui/SearchableSelect";

export default async function NewUserPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireCapability("canManageUsers");
  const { error } = await searchParams;

  const [departments, roles, activeUsers] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { isActive: true, roleId: { not: null } }, select: { id: true, fullName: true } }),
  ]);

  const departmentOptions = departments.map((d) => ({ value: String(d.id), label: d.name }));
  const roleOptionsForAdd = roles.map((role) => ({
    value: String(role.id),
    label: role.name + (role.isTopOfHierarchy ? " (no manager)" : ""),
  }));

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <Link href="/admin/users" className="text-sm font-medium text-sky-600 hover:text-sky-800">
        &larr; User Management
      </Link>
      <h1 className="mt-2 text-3xl font-bold text-[#16213e]">Add user</h1>
      <p className="mt-1 text-sm text-slate-500">
        Creates a new account and takes you straight to their profile.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <Card className="mt-6">
        <form action={createUserAction} className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <input
            name="fullName"
            placeholder="Full name"
            required
            className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm md:col-span-3"
          />
          <input
            name="username"
            placeholder="Username"
            required
            className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm md:col-span-3"
          />
          <input
            name="email"
            type="email"
            placeholder="Email (optional)"
            className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm md:col-span-3"
          />
          <input
            name="password"
            type="password"
            placeholder="Password"
            required
            minLength={8}
            className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm md:col-span-3"
          />
          <SearchableSelect name="roleId" placeholder="Staff role (Level — admin-only visibility)" options={roleOptionsForAdd} className="col-span-2 md:col-span-3" />
          <input
            name="jobTitle"
            placeholder="Job title (shown to everyone, e.g. Sr Software Engineer)"
            className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm md:col-span-3"
          />
          <SearchableSelect name="discipline" placeholder="Discipline" emptyOptionLabel="(none)" options={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))} className="col-span-2 md:col-span-2" />
          <SearchableSelect name="departmentId" placeholder="Department (optional)" options={departmentOptions} className="col-span-2 md:col-span-2" />
          <SearchableSelect
            name="reportsToId"
            className="col-span-2 md:col-span-2"
            placeholder="Reports to"
            emptyOptionLabel="(blank if top of hierarchy)"
            options={activeUsers.map((u) => ({ value: String(u.id), label: u.fullName }))}
          />
          <Button type="submit" className="col-span-2 justify-center md:col-span-6">
            Add user
          </Button>
        </form>
      </Card>
    </div>
  );
}
