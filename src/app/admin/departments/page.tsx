import { requireCapability } from "@/lib/auth";
import { createDepartmentAction } from "./actions";
import DepartmentsTiles from "@/components/DepartmentsTiles";
import { getDepartmentsOverview, toneForKind, KIND_LABEL } from "@/lib/departments";
import { getUnitOptions } from "@/lib/units";

export default async function AdminDepartmentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
   await requireCapability("canManageDepartments");
   const { error } = await searchParams;
   const [departments, units] = await Promise.all([getDepartmentsOverview(), getUnitOptions()]);

   return (
      <DepartmentsTiles
         error={error}
         units={units}
         createAction={createDepartmentAction}
         departments={departments.map((department) => ({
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
