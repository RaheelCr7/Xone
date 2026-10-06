import { requireUser, isSuperAdmin, hasCapability } from "@/lib/auth";
import { loadReportsData } from "@/lib/reportsData";
import { loadUtilisation } from "@/lib/utilisationData";
import ReportsClient from "@/components/ReportsClient";

export default async function ReportsPage() {
  const user = await requireUser();
  const [data, utilisation] = await Promise.all([loadReportsData(user), loadUtilisation(user)]);
  const canExport = isSuperAdmin(user) || hasCapability(user, "canExportPerformance");

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Reports</h1>
      <p className="mt-1 text-sm text-slate-500">
        Scores and project utilisation for the people within your scope. Pick a person or project to see the detail.
      </p>
      <ReportsClient
        people={data.people}
        projects={data.projects}
        utilisation={utilisation}
        periods={data.periods}
        threshold={data.threshold}
        streak={data.streak}
        canExport={canExport}
      />
    </div>
  );
}
