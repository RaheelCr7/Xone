import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasTeamDashboard } from "@/lib/hierarchy";
import { getPerformanceScope } from "@/lib/authorization";
import { getTeamDashboardData } from "@/lib/dashboard";
import DashboardClient from "@/components/DashboardClient";

export default async function DashboardPage() {
  const user = await requireUser();

  if (!(await hasTeamDashboard(user))) {
    redirect("/home");
  }

  const scopeIds = await getPerformanceScope(user);
  const { people, scores } = await getTeamDashboardData(scopeIds);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-500">
        Team performance across your scope — filter by manager, spot best and worst performers.
      </p>

      <div className="mt-6">
        <DashboardClient currentUserId={user.id} people={people} scores={scores} />
      </div>
    </div>
  );
}
