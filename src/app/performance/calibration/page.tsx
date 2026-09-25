import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";

export default async function CalibrationPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canManagePerformance");
   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   // Use the most recent year for ordinary calibration; older reviews remain retained.
   const cutoff = new Date();
   cutoff.setFullYear(cutoff.getFullYear() - 1);
   const approvedScores = await prisma.weeklyScore.findMany({
      where: { status: "APPROVED", submittedAt: { gte: cutoff } },
      include: { scorer: { select: { id: true, fullName: true } }, targetUser: { select: { role: { select: { name: true } } } } },
      orderBy: { scorerId: "asc" },
   });

   // Group by scorer
   const scorerMap = new Map<number, { name: string; scores: number[]; roles: string[] }>();
   for (const score of approvedScores) {
      const existing = scorerMap.get(score.scorerId) ?? { name: score.scorer.fullName, scores: [], roles: [] };
      existing.scores.push(score.averagePercent);
      existing.roles.push(score.targetUser.role?.name ?? "Unknown");
      scorerMap.set(score.scorerId, existing);
   }

   const calibrationData = [...scorerMap.entries()].map(([scorerId, data]) => {
      const avg = data.scores.length > 0 ? Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length) : 0;
      const distribution = {
         above90: data.scores.filter((s) => s >= 90).length,
         between80_89: data.scores.filter((s) => s >= 80 && s < 90).length,
         between70_79: data.scores.filter((s) => s >= 70 && s < 80).length,
         below70: data.scores.filter((s) => s < 70).length,
      };
      return { scorerId, name: data.name, reviewCount: data.scores.length, avgScore: avg, distribution };
   });

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Calibration</h1>
         <p className="mt-1 text-sm text-slate-500">
            Compare scoring patterns across managers for the past year. This view displays factual distributions only.
         </p>

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Manager</th>
                     <th className="px-5 py-3 text-center">Reviews</th>
                     <th className="px-5 py-3 text-center">Avg Score</th>
                     <th className="px-5 py-3 text-center">90-100</th>
                     <th className="px-5 py-3 text-center">80-89</th>
                     <th className="px-5 py-3 text-center">70-79</th>
                     <th className="px-5 py-3 text-center">Below 70</th>
                  </tr>
               </thead>
               <tbody>
                  { calibrationData.map((row) => (
                     <tr key={row.scorerId} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-[#16213e]">{row.name}</td>
                        <td className="px-5 py-3 text-center">{row.reviewCount}</td>
                        <td className="px-5 py-3 text-center font-medium">{row.avgScore}%</td>
                        <td className="px-5 py-3 text-center">{row.distribution.above90}</td>
                        <td className="px-5 py-3 text-center">{row.distribution.between80_89}</td>
                        <td className="px-5 py-3 text-center">{row.distribution.between70_79}</td>
                        <td className="px-5 py-3 text-center">{row.distribution.below70}</td>
                     </tr>
                  ))}
                  {calibrationData.length === 0 && (
                     <tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-400">No approved reviews available for calibration.</td></tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
