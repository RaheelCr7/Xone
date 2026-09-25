import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createDepartmentAction, deleteDepartmentAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";

export default async function AdminDepartmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireCapability("canManageDepartments");
  const { error } = await searchParams;

  const departments = await prisma.department.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { users: { where: { isActive: true } } } },
    },
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Departments</h1>
      <p className="mt-1 text-sm text-slate-500">
        Purely organizational grouping — not tied to scoring. KPI lists are configured per staff
        role under Admin → Staff Roles &amp; KPIs.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="mt-6">
        <form action={createDepartmentAction} className="flex gap-2">
          <input
            name="name"
            placeholder="New department name"
            required
            className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
          />
          <Button type="submit">Create department</Button>
        </form>
      </section>

      <section className="mt-6 space-y-3">
        {departments.map((department) => (
          <Card key={department.id} className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-[#16213e]">{department.name}</p>
              <p className="text-xs text-slate-400">{department._count.users} active user(s)</p>
            </div>
            <form action={deleteDepartmentAction}>
              <input type="hidden" name="departmentId" value={department.id} />
              <button
                type="submit"
                className="text-xs font-medium text-rose-600 hover:text-rose-800"
                title={
                  department._count.users > 0
                    ? "Reassign users off this department before deleting"
                    : undefined
                }
              >
                Delete
              </button>
            </form>
          </Card>
        ))}
        {departments.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">No departments yet.</p>
          </Card>
        )}
      </section>
    </div>
  );
}
