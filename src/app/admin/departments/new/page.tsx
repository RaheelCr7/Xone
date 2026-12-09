import { departmentVisibility } from "@/lib/departmentVisibility";
import { redirect } from "next/navigation";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import PageHeader from "@/components/screen/PageHeader";
import NewDepartmentForm from "@/components/NewDepartmentForm";
import { createDepartmentAction } from "../actions";

export default async function NewDepartmentPage({ searchParams }: { searchParams: Promise<{ error?: string; unit?: string }> }) {
   const actor = await requireCapability("canManageDepartments");
   if (departmentVisibility(actor) !== null) redirect("/admin/departments");
   const { error } = await searchParams;
   const users = await withAutomaticRelations(await prisma.user.findMany({ where: { isActive: true, isSuspended: false, isSuperAdmin: false }, select: { id: true, fullName: true, jobTitle: true }, orderBy: { fullName: "asc" } }));

   return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
         <Link href="/admin/departments" className="text-sm font-medium text-primary hover:underline">
            &larr; Departments
         </Link>
         <div className="mt-2">
            <PageHeader title="New department" subtitle="Create a department, assign its head, then add resources to it." />
         </div>
         {error && (
            <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
               {error}
            </div>
         )}
         <div className="mt-5">
            <NewDepartmentForm
               people={users.map((u) => ({ id: u.id, label: u.jobTitle ? `${u.fullName} · ${u.jobTitle}` : u.fullName }))}
               action={createDepartmentAction}
            />
         </div>
      </div>
   );
}
