import { hasCapability, type UserWithRole } from "@/lib/auth";
import { getDepartmentOptions, getUnitOptions } from "@/lib/units";
import { visibleWorkspaceTabs, type WorkspaceTabKey } from "@/lib/resourceWorkspace";
import ResourceWorkspaceBar from "@/components/screen/ResourceWorkspaceBar";

/** Server wrapper: reads what this person may see, then renders the shared Resources tab bar and filters. */
export default async function ResourceWorkspace({ user, active }: { user: UserWithRole; active: WorkspaceTabKey }) {
   const tabs = visibleWorkspaceTabs((capability) => hasCapability(user, capability));
   const [units, departments] = await Promise.all([getUnitOptions(), getDepartmentOptions()]);
   return <ResourceWorkspaceBar tabs={tabs} active={active} units={units} departments={departments} />;
}
