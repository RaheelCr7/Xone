import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasTeamDashboard, getVisibleScopeUserIds } from "@/lib/hierarchy";
import { getTeamDashboardData } from "@/lib/dashboard";
import DashboardClient from "@/components/DashboardClient";

export default async function DashboardPage() {
  const user = await requireUser();

  if (!(await hasTeamDashboard(user))) {
    redirect("/me");
  }

  const scopeIds = await getVisibleScopeUserIds(user);
  const { people, scores } = await getTeamDashboardData(scopeIds);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Dashboard</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Team performance across your scope — filter by manager, spot best and worst performers.
      </p>

      <div className="mt-6">
        <DashboardClient currentUserId={user.id} people={people} scores={scores} />
      </div>
    </div>
  );
}
