import { departmentVisibility } from "@/lib/departmentVisibility";
import { requireAnyCapability, hasCapability } from "@/lib/auth";
import DepartmentsTiles from "@/components/DepartmentsTiles";
import { getDepartmentsOverview, toneForKind, KIND_LABEL } from "@/lib/departments";

export default async function AdminDepartmentsPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
   const actor = await requireAnyCapability(["canViewDepartments", "canViewAllDepartments"]);
   const scope = departmentVisibility(actor);
   const { error, notice } = await searchParams;
   const departments = await getDepartmentsOverview();

   return (
      <DepartmentsTiles
         error={error}
         notice={notice}
         canCreate={hasCapability(actor, "canManageDepartments") && scope === null}
         departments={departments.filter(department => scope === null || scope.includes(department.id)).map((department) => ({
            id: department.id,
            name: department.name,
            kind: department.kind,
            active: department.active,
            unitId: department.unitId,
            unitName: department.unitName,
            hodName: department.hod?.fullName ?? null,
            staff: department.staff,
            projects: department.projects,
            allocatedPercent: department.allocatedPercent,
            tone: toneForKind(department.kind),
            kindLabel: department.kind ? KIND_LABEL[department.kind] : "Unclassified",
         }))}
      />
   );
}
