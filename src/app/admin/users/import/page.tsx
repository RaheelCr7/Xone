import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { importUsersAction } from "../actions";
import ImportUsersForm from "@/components/ImportUsersForm";

export default async function ImportUsersPage() {
  await requireCapability("canManageUsers");

  const [roles, departments, managers] = await Promise.all([
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    withAutomaticRelations(prisma.user.findMany({ where: { isActive: true, roleId: { not: null } }, select: userRef, orderBy: { fullName: "asc" } })),
  ]);

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <Link href="/admin/users" className="text-sm font-medium text-primary hover:underline">
        &larr; People
      </Link>
      <h1 className="mt-2 text-3xl font-bold text-ink">Import people</h1>
      <p className="mt-1 text-sm text-slate-500">Add many people from a CSV. Each row is checked on its own, so one bad row doesn&apos;t stop the rest.</p>
      <div className="mt-6">
        <ImportUsersForm
          action={importUsersAction}
          roles={roles.map((r) => ({ value: String(r.id), label: r.name }))}
          departments={departments.map((d) => ({ value: String(d.id), label: d.name }))}
          managers={managers.map((m) => ({ value: String(m.id), label: m.fullName }))}
        />
      </div>
    </div>
  );
}
