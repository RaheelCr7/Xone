import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUnitOptions } from "@/lib/units";
import PageHeader from "@/components/screen/PageHeader";
import NewDepartmentForm from "@/components/NewDepartmentForm";
import { createDepartmentAction } from "../actions";

export default async function NewDepartmentPage({ searchParams }: { searchParams: Promise<{ error?: string; unit?: string }> }) {
   await requireCapability("canManageDepartments");
   const { error, unit } = await searchParams;
   const [units, users] = await Promise.all([
      getUnitOptions(),
      prisma.user.findMany({ where: { isActive: true, isSuspended: false, isSuperAdmin: false }, select: { id: true, fullName: true, jobTitle: true }, orderBy: { fullName: "asc" } }),
   ]);
   const requested = Number(unit);
   const defaultUnitId = Number.isInteger(requested) && units.some((u) => u.id === requested) ? requested : null;

   return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
         <Link href="/admin/departments" className="text-sm font-medium text-primary hover:underline">
            &larr; Departments
         </Link>
         <div className="mt-2">
            <PageHeader title="New department" subtitle="Choose the unit first, then name it. You can change any of this later from the department's page." />
         </div>
         {error && (
            <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
               {error}
            </div>
         )}
         <div className="mt-5">
            <NewDepartmentForm
               units={units}
               people={users.map((u) => ({ id: u.id, label: u.jobTitle ? `${u.fullName} · ${u.jobTitle}` : u.fullName }))}
               defaultUnitId={defaultUnitId}
               action={createDepartmentAction}
            />
         </div>
      </div>
   );
}
