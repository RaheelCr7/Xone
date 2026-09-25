import { requireUser, hasCapability } from "@/lib/auth";
import { getSkillsMatrix } from "@/lib/resourceCandidateScoring";
import { PROFICIENCY_LABEL } from "@/lib/resourceSkillMatch";
import Card from "@/components/ui/Card";

export default async function SkillsMatrixPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewSkillsMatrix") || hasCapability(user, "canManageSkills");
   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const { skills, users } = await getSkillsMatrix();

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Skills Matrix</h1>
         <p className="mt-1 text-sm text-slate-500">
            Organization-wide skill proficiency overview.
         </p>

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="sticky left-0 bg-white px-5 py-3">Resource</th>
                     <th className="px-2 py-3">Role</th>
                     {skills.slice(0, 15).map((skill) => (
                        <th key={skill.id} className="px-2 py-3 text-center" title={skill.name}>
                            <span className="inline-block max-w-[80px] truncate">{skill.code}</span>
                         </th>
                     ))}
                     {skills.length > 15 && <th className="px-2 py-3 text-slate-400">+{skills.length - 15} more</th>}
                  </tr>
               </thead>
               <tbody>
                  {users.map((u) => (
                     <tr key={u.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="sticky left-0 bg-white px-5 py-3 font-medium text-[#16213e]">{u.fullName}</td>
                        <td className="px-2 py-3 text-xs text-slate-500">{u.roleName ?? "—"}</td>
                        {skills.slice(0, 15).map((skill) => {
                           const userSkill = u.skillMap.get(skill.id);
                           return (
                              <td key={skill.id} className="px-2 py-3 text-center">
                                 {userSkill ? (
                                    <span
                                       className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                          userSkill.proficiencyLevel === "EXPERT"
                                             ? "bg-emerald-100 text-emerald-700"
                                             : userSkill.proficiencyLevel === "ADVANCED"
                                               ? "bg-sky-100 text-sky-700"
                                               : userSkill.proficiencyLevel === "INTERMEDIATE"
                                                 ? "bg-amber-100 text-amber-700"
                                                 : "bg-slate-100 text-slate-600"
                                       }`}
                                       title={`${PROFICIENCY_LABEL[userSkill.proficiencyLevel]} - ${userSkill.yearsExperience}y`}
                                    >
                                       {userSkill.proficiencyLevel.slice(0, 3)}
                                    </span>
                                 ) : (
                                    <span className="text-slate-300">—</span>
                                 )}
                              </td>
                           );
                        })}
                        {skills.length > 15 && <td className="px-2 py-3 text-center text-slate-400">...</td>}
                     </tr>
                  ))}
                  {users.length === 0 && (
                     <tr>
                        <td colSpan={18} className="px-5 py-8 text-center text-sm text-slate-400">
                           No resources found.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
