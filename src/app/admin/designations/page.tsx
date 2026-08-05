import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  addKpiAction,
  createDesignationAction,
  deleteDesignationAction,
  deleteKpiAction,
  updateKpiAction,
} from "./actions";

export default async function AdminDesignationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireAdmin();
  const { error } = await searchParams;

  const designations = await prisma.designation.findMany({
    orderBy: { name: "asc" },
    include: {
      kpis: { orderBy: { order: "asc" } },
      _count: { select: { users: { where: { isActive: true } } } },
    },
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Designations &amp; KPIs</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Each designation has its own editable KPI list. Nothing here is hardcoded.
      </p>

      {error && (
        <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      <section className="mt-6">
        <form action={createDesignationAction} className="flex gap-2">
          <input
            name="name"
            placeholder="New designation name"
            required
            className="flex-1 rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Create designation
          </button>
        </form>
      </section>

      <section className="mt-8 space-y-6">
        {designations.map((designation) => (
          <div key={designation.id} className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900">{designation.name}</h2>
              <form action={deleteDesignationAction}>
                <input type="hidden" name="designationId" value={designation.id} />
                <button
                  type="submit"
                  className="text-xs text-red-600 underline hover:text-red-800"
                  title={
                    designation._count.users > 0
                      ? "Reassign users off this designation before deleting"
                      : undefined
                  }
                >
                  Delete designation
                </button>
              </form>
            </div>

            <ol className="mt-3 space-y-1.5">
              {designation.kpis.map((kpi, index) => (
                <li key={kpi.id} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-xs text-neutral-400">{index + 1}.</span>
                  <form action={updateKpiAction} className="flex flex-1 items-center gap-2">
                    <input type="hidden" name="kpiId" value={kpi.id} />
                    <input
                      name="text"
                      defaultValue={kpi.text}
                      className="flex-1 rounded-md border border-neutral-300 px-2 py-1 text-sm"
                    />
                    <button type="submit" className="text-xs text-neutral-600 underline hover:text-neutral-900">
                      Save
                    </button>
                  </form>
                  <form action={deleteKpiAction}>
                    <input type="hidden" name="kpiId" value={kpi.id} />
                    <button type="submit" className="text-xs text-red-600 underline hover:text-red-800">
                      Remove
                    </button>
                  </form>
                </li>
              ))}
              {designation.kpis.length === 0 && (
                <li className="text-sm text-neutral-400">No KPIs yet.</li>
              )}
            </ol>

            <form action={addKpiAction} className="mt-3 flex gap-2">
              <input type="hidden" name="designationId" value={designation.id} />
              <input
                name="text"
                placeholder="Add a KPI line"
                required
                className="flex-1 rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50"
              >
                Add KPI
              </button>
            </form>
          </div>
        ))}
      </section>
    </div>
  );
}
