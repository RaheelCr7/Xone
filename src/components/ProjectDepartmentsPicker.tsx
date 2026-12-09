export default function ProjectDepartmentsPicker({ departments, selectedIds = [] }: {
   departments: { id: number; name: string }[];
   selectedIds?: number[];
}) {
   return <fieldset className="sm:col-span-2 rounded-xl border border-slate-200 p-3" data-testid="project-departments-picker">
      <legend className="px-1 text-sm font-medium text-slate-600">Departments *</legend>
      <input type="hidden" name="departmentsPresent" value="1" />
      <p className="mb-2 text-xs text-slate-500">Choose the department this project belongs to. Select more than one when departments work together.</p>
      <div className="grid gap-2 sm:grid-cols-2">
         {departments.map(department => <label key={department.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
            <input type="checkbox" name="departmentIds" value={department.id} defaultChecked={selectedIds.includes(department.id)} className="accent-primary" />{department.name}
         </label>)}
      </div>
      {!departments.length && <p className="text-sm text-amber-700">Create an active department in Administration → Departments first.</p>}
   </fieldset>;
}
