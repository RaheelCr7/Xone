import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  addKpiAction,
  createDesignationAction,
  deleteDesignationAction,
  deleteKpiAction,
  updateKpiAction,
} from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";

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
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Designations &amp; KPIs</h1>
      <p className="mt-1 text-sm text-slate-500">
        Each designation has its own editable KPI list. Nothing here is hardcoded.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="mt-6">
        <form action={createDesignationAction} className="flex gap-2">
          <input
            name="name"
            placeholder="New designation name"
            required
            className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
          />
          <Button type="submit">Create designation</Button>
        </form>
      </section>

      <section className="mt-6 space-y-4">
        {designations.map((designation) => (
          <Card key={designation.id}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#16213e]">{designation.name}</h2>
              <form action={deleteDesignationAction}>
                <input type="hidden" name="designationId" value={designation.id} />
                <button
                  type="submit"
                  className="text-xs font-medium text-rose-600 hover:text-rose-800"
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
                  <span className="w-5 shrink-0 text-xs text-slate-400">{index + 1}.</span>
                  <form action={updateKpiAction} className="flex flex-1 items-center gap-2">
                    <input type="hidden" name="kpiId" value={kpi.id} />
                    <input
                      name="text"
                      defaultValue={kpi.text}
                      className="flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
                    />
                    <button type="submit" className="text-xs font-medium text-sky-600 hover:text-sky-800">
                      Save
                    </button>
                  </form>
                  <form action={deleteKpiAction}>
                    <input type="hidden" name="kpiId" value={kpi.id} />
                    <button type="submit" className="text-xs font-medium text-rose-600 hover:text-rose-800">
                      Remove
                    </button>
                  </form>
                </li>
              ))}
              {designation.kpis.length === 0 && (
                <li className="text-sm text-slate-400">No KPIs yet.</li>
              )}
            </ol>

            <form action={addKpiAction} className="mt-3 flex gap-2">
              <input type="hidden" name="designationId" value={designation.id} />
              <input
                name="text"
                placeholder="Add a KPI line"
                required
                className="flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
              <Button type="submit" variant="outline">
                Add KPI
              </Button>
            </form>
          </Card>
        ))}
      </section>
    </div>
  );
}
