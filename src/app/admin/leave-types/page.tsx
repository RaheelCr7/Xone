import { requireCapability } from "@/lib/auth";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import SubmitButton from "@/components/ui/SubmitButton";
import { getAllLeaveTypes } from "@/lib/leave/leaveQueries";
import { createLeaveTypeAction, setLeaveTypeActiveAction, updateLeaveTypeAction } from "./actions";

export default async function LeaveTypesPage({ searchParams }: { searchParams: Promise<{ error?: string; created?: string; updated?: string }> }) {
   await requireCapability("canManageLeaveTypes");
   const { error, created, updated } = await searchParams;
   const types = await getAllLeaveTypes();
   const input = "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Leave types</h1>
         <p className="mt-1 text-sm text-slate-500">Deactivating a type hides it from new requests; existing requests keep it.</p>
         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" data-testid="leave-error">{error}</div>}
         {(created || updated) && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Saved.</div>}

         <Card className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Add a leave type</h2>
            <form action={createLeaveTypeAction} className="mt-3 grid gap-3 sm:grid-cols-6">
               <label className="text-sm text-slate-600">Code<input name="code" required className={input} placeholder="STUDY" /></label>
               <label className="text-sm text-slate-600 sm:col-span-2">Name<input name="name" required className={input} /></label>
               <label className="text-sm text-slate-600">Order<input name="displayOrder" type="number" min={0} defaultValue={100} className={input} /></label>
               <label className="text-sm text-slate-600">Days per year<input name="annualAllowanceDays" type="number" min={0} max={366} className={input} placeholder="no limit" /></label>
               <label className="flex items-end gap-2 pb-2 text-sm text-slate-600"><input type="checkbox" name="paid" defaultChecked /> Paid</label>
               <div className="sm:col-span-6"><SubmitButton pendingLabel="Adding…">Add leave type</SubmitButton></div>
            </form>
         </Card>

         <Card className="mt-6 p-0">
            <div className="overflow-x-auto">
               <table className="w-full text-left text-sm" data-testid="leave-types-table">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">Type</th><th className="px-5 py-3">Requests</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Edit</th><th className="px-5 py-3" /></tr></thead>
                  <tbody>
                     {types.map((type) => (
                        <tr key={type.id} className="border-b border-slate-50 align-top last:border-0">
                           <td className="px-5 py-3"><span className="font-mono text-xs text-slate-400">{type.code}</span><div className="font-medium text-[#16213e]">{type.name}</div>{!type.paid && <Badge variant="neutral">Unpaid</Badge>}</td>
                           <td className="px-5 py-3 text-slate-500">{type._count.requests}</td>
                           <td className="px-5 py-3"><Badge variant={type.active ? "success" : "neutral"}>{type.active ? "Active" : "Inactive"}</Badge></td>
                           <td className="px-5 py-3">
                              <form action={updateLeaveTypeAction} className="flex flex-wrap items-center gap-2">
                                 <input type="hidden" name="id" value={type.id} />
                                 <input name="code" defaultValue={type.code} className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs" />
                                 <input name="name" defaultValue={type.name} className="w-40 rounded-lg border border-slate-200 px-2 py-1 text-xs" />
                                 <input name="displayOrder" type="number" defaultValue={type.displayOrder} className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs" />
                                 <input name="annualAllowanceDays" type="number" min={0} max={366} defaultValue={type.annualAllowanceDays ?? ""} placeholder="days/yr" title="Working days per year (empty = no limit)" className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs" />
                                 <label className="text-xs text-slate-500"><input type="checkbox" name="paid" defaultChecked={type.paid} /> paid</label>
                                 <SubmitButton variant="outline">Save</SubmitButton>
                              </form>
                           </td>
                           <td className="px-5 py-3 text-right">
                              <form action={setLeaveTypeActiveAction}>
                                 <input type="hidden" name="id" value={type.id} />
                                 <input type="hidden" name="active" value={type.active ? "false" : "true"} />
                                 <SubmitButton variant={type.active ? "danger" : "secondary"} data-testid={`toggle-type-${type.code}`}>{type.active ? "Deactivate" : "Activate"}</SubmitButton>
                              </form>
                           </td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </div>
         </Card>
      </div>
   );
}
