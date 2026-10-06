import { requireUser, hasCapability } from "@/lib/auth";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { getAllSkills, SKILL_CATEGORY_LABEL } from "@/lib/resourceSkills";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { createSkillAction } from "./actions";

const CATEGORY_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   PROGRAMMING_LANGUAGE: "success",
   FRAMEWORK: "success",
   DATABASE: "warning",
   CLOUD: "warning",
   PRODUCT: "success",
   DOMAIN: "warning",
   METHODOLOGY: "neutral",
   TOOL: "neutral",
   FUNCTIONAL: "warning",
   MANAGEMENT: "danger",
   OTHER: "neutral",
};

export default async function SkillsPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string; created?: string; updated?: string }>;
}) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageSkills");

   const { error, created, updated } = await searchParams;
   const skills = await getAllSkills(true);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="skills" />
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-ink">Skills Catalog</h1>
               <p className="mt-1 text-sm text-slate-500">
                  Manage the organization&apos;s skill master data.
               </p>
            </div>
         </div>

         {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
         {created && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Skill created.</div>}
         {updated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Skill updated.</div>}

         {/* Create skill form */}
         {canManage && (
            <Card className="mt-6">
               <p className="text-sm font-semibold text-ink">Add skill</p>
               <form action={createSkillAction} className="mt-2 flex flex-wrap items-end gap-3">
                  <label className="block">
                     <span className="text-xs text-slate-500">Code</span>
                     <input name="code" required placeholder="JAVA" className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <label className="block">
                     <span className="text-xs text-slate-500">Name</span>
                     <input name="name" required placeholder="Java" className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <label className="block">
                     <span className="text-xs text-slate-500">Category</span>
                     <select name="category" defaultValue="PROGRAMMING_LANGUAGE" className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">
                        {Object.entries(SKILL_CATEGORY_LABEL).map(([key, label]) => (
                           <option key={key} value={key}>{label}</option>
                        ))}
                     </select>
                  </label>
                  <label className="block flex-1">
                     <span className="text-xs text-slate-500">Description</span>
                     <input name="description" className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <Button type="submit">Add</Button>
               </form>
            </Card>
         )}

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Code</th>
                     <th className="px-5 py-3">Name</th>
                     <th className="px-5 py-3">Category</th>
                     <th className="px-5 py-3">Status</th>
                  </tr>
               </thead>
               <tbody>
                  {skills.map((skill) => (
                     <tr key={skill.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3 font-mono text-xs text-slate-500">{skill.code}</td>
                        <td className="px-5 py-3 font-medium text-ink">{skill.name}</td>
                        <td className="px-5 py-3">
                           <Badge variant={CATEGORY_VARIANT[skill.category] ?? "neutral"}>
                              {SKILL_CATEGORY_LABEL[skill.category]}
                           </Badge>
                        </td>
                        <td className="px-5 py-3">
                           <Badge variant={skill.active ? "success" : "danger"}>
                              {skill.active ? "Active" : "Inactive"}
                           </Badge>
                        </td>
                     </tr>
                  ))}
                  {skills.length === 0 && (
                     <tr>
                        <td colSpan={4} className="px-5 py-8 text-center text-sm text-slate-400">
                           No skills in the catalog yet. Add the skills you want to track using the form above.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
