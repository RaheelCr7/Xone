import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { getBenchUsers } from "@/lib/resourceBench";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import NoAccess from "@/components/NoAccess";
import BenchView from "@/components/BenchView";
import { getAssignableProjects } from "@/lib/resourceManage";
import { RESOURCE_GROUPS, parseResourceGroup } from "@/lib/resourceGroups";
import { localCalendarDay, formatCalendarDay } from "@/lib/leave/leaveRules";
import type { BenchPerson } from "@/lib/benchView";
import PageHeader from "@/components/screen/PageHeader";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";

export default async function BenchPage({ searchParams }: { searchParams: Promise<{ group?: string; unit?: string; department?: string }> }) {
   const user = await requireUser();
   const showLevel = canViewStaffLevel(user);
   const canAssign = hasCapability(user, "canAssignResources");
   const canView = hasCapability(user, "canViewBench") || hasCapability(user, "canViewResources");
   if (!canView) return <NoAccess />;
   const sp = await searchParams;

   const unitFilter = sp.unit && Number.isInteger(Number(sp.unit)) ? Number(sp.unit) : null;
   const departmentFilter = sp.department && Number.isInteger(Number(sp.department)) ? Number(sp.department) : null;
   const [allBench, dropProjects] = await Promise.all([getBenchUsers(user), canAssign ? getAssignableProjects() : Promise.resolve([])]);
   const benchUsers = allBench.filter((u) => (unitFilter === null || u.unitId === unitFilter) && (departmentFilter === null || u.departmentId === departmentFilter));

   const people: BenchPerson[] = await Promise.all(
      benchUsers.map(async (u) => {
         const performance = await getAuthorizedPerformanceSummary(user, u.id);
         return {
            id: u.id,
            name: u.fullName,
            group: u.group,
            staffRole: (showLevel ? u.roleName : u.jobTitle) ?? null,
            department: u.departmentName,
            manager: u.managerName,
            lastProject: u.lastProjectName,
            benchSince: u.benchSince,
            kpi: performance?.warningStatus ?? null,
         };
      }),
   );

   const firstWithPeople = RESOURCE_GROUPS.find((g) => people.some((p) => p.group === g.key))?.key;
   const initialGroup = sp.group ? parseResourceGroup(sp.group) : (firstWithPeople ?? parseResourceGroup(undefined));

   return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
         <ResourceWorkspace user={user} active="bench" />
         <PageHeader title="Bench" subtitle="People with no active allocation, available for new assignments." />
         <BenchView
            people={people}
            projects={dropProjects.map((p) => ({ id: p.id, name: p.name }))}
            canAssign={canAssign}
            todayIso={formatCalendarDay(localCalendarDay(new Date()))}
            initialGroup={initialGroup}
            staffRoleLabel={showLevel ? "Showing each person's level." : "Showing each person's job title."}
         />
      </div>
   );
}
