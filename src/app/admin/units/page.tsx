import { requireCapability } from "@/lib/auth";
import { getUnitsOverview } from "@/lib/units";
import { UnitTile } from "@/components/UnitsBits";

export default async function AdminUnitsPage() {
   await requireCapability("canManageDepartments");
   const units = await getUnitsOverview();
   const needHead = units.filter((u) => !u.head).length;

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <h1 className="text-3xl font-bold text-ink">Units</h1>
         <p className="mt-1 max-w-2xl text-sm text-slate-500">Open a unit to see its people, projects and workload. Departments and projects belong to one unit; people appear in every unit they are assigned to.</p>
         {needHead > 0 && <p className="mt-3 inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-700">{needHead} {needHead === 1 ? "unit needs" : "units need"} a head</p>}
         <div className="stagger mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="unit-tiles">
            {units.map((unit) => <UnitTile key={unit.id} unit={unit} />)}
         </div>
      </div>
   );
}
