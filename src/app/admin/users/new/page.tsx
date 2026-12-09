import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { sortStaffRoles } from "@/lib/staffRoleHierarchy";
import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createUserAction } from "../actions";
import NewUserForm from "@/components/NewUserForm";

export default async function NewUserPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireCapability("canManageUsers");
  const { error } = await searchParams;

  const [departments, roles, users] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.role.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isTopOfHierarchy: true, departmentId: true, hierarchyOrder: true } }),
    withAutomaticRelations(prisma.user.findMany({
      select: { id: true, fullName: true, username: true, email: true, roleId: true, departmentId: true, discipline: true, reportsToId: true, jobTitle: true, isActive: true },
      orderBy: { fullName: "asc" },
    })),
  ]);

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <Link href="/admin/users" className="text-sm font-medium text-primary hover:underline">
        &larr; People
      </Link>
      <h1 className="mt-2 text-3xl font-bold text-ink">Add employee</h1>
      <p className="mt-1 text-sm text-slate-500">One short form. You&apos;ll land on their page afterwards to finish anything else.</p>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="mt-6">
        <NewUserForm action={createUserAction} roles={sortStaffRoles(roles)} departments={departments} users={users} />
      </div>
      <p className="mt-4 text-xs text-slate-400">
        Adding many people? <Link href="/admin/users/import" className="font-medium text-primary hover:underline">Import a CSV</Link> instead.
      </p>
    </div>
  );
}
