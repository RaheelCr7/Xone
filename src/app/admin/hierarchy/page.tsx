import { requireUser } from "@/lib/auth";
import { canViewOrganisationHierarchy, getOrganisationHierarchy } from "@/lib/organisationHierarchy";
import OrganisationHierarchy from "@/components/OrganisationHierarchy";
import NoAccess from "@/components/NoAccess";
import PageHeader from "@/components/screen/PageHeader";

export default async function OrganisationHierarchyPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
   const actor = await requireUser();
   if (!canViewOrganisationHierarchy(actor)) return <NoAccess />;
   const [data, params] = await Promise.all([getOrganisationHierarchy(actor), searchParams]);
   return <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-8 sm:px-6">
      <PageHeader title="Organisation hierarchy" subtitle="Departments, leadership and reporting lines across the organisation." />
      {params.error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{params.error}</p>}
      {params.saved && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">Reporting line saved. The organisation chart and reporting scopes now reflect the change.</p>}
      <OrganisationHierarchy data={data} />
   </div>;
}
