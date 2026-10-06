import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { getManagement360 } from "@/lib/insights/management360";
import { getOperationsSnapshot } from "@/lib/insights/operationsSnapshot";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import Management360View from "@/components/Management360View";
import NoAccess from "@/components/NoAccess";

export default async function Management360Page() {
   const user = await requireUser();
   const canView = hasCapability(user, "canManagePerformance") && (hasCapability(user, "canViewForecast") || hasCapability(user, "canViewCapacity"));
   if (!canView) return <NoAccess />;

   const [data, operations, policy] = await Promise.all([getManagement360(user), getOperationsSnapshot(), getScoringPolicy()]);
   return <Management360View data={data} operations={operations} dangerThresholdPercent={policy.dangerThresholdPercent} showRoles={canViewStaffLevel(user)} />;
}
