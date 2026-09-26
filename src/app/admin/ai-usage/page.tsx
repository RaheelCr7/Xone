import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";

const DAYS = 7;

export default async function AiUsagePage() {
   await requireCapability("canViewAuditLog");
   // eslint-disable-next-line react-hooks/purity
   const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000);
   const rows = await prisma.aIInteraction.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { user: { select: { fullName: true } } },
   });
   const total = rows.length;
   const quick = rows.filter((row) => row.quickAnswer).length;
   const model = rows.filter((row) => !row.quickAnswer);
   const problems = rows.filter((row) => row.status !== "SUCCESS");
   const down = rows.filter((row) => row.feedback === "DOWN");
   const tokensIn = model.reduce((sum, row) => sum + (row.inputTokens ?? 0), 0);
   const tokensOut = model.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0);
   const durations = model.map((row) => row.durationMs ?? 0).filter((ms) => ms > 0);
   const avgSeconds = durations.length ? (durations.reduce((a, b) => a + b, 0) / durations.length / 1000).toFixed(1) : "—";
   const attention = rows.filter((row) => row.status !== "SUCCESS" || row.feedback === "DOWN").slice(0, 50);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">AI usage</h1>
         <p className="mt-1 text-sm text-slate-500">Last {DAYS} days. Questions can contain names, so this page needs the audit-log permission. Answers are not stored, only the question, the data sources used and the outcome.</p>

         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6" data-testid="ai-usage-stats">
            <StatCard dark label="Questions" value={total} />
            <StatCard tint="green" label="Instant answers" value={quick} />
            <StatCard tint="amber" label="Failed or partial" value={problems.length} />
            <StatCard tint="red" label="Marked not helpful" value={down.length} />
            <StatCard tint="blue" label="Avg model time (s)" value={avgSeconds} />
            <StatCard tint="purple" label="Model tokens (in / out)" value={`${tokensIn.toLocaleString()} / ${tokensOut.toLocaleString()}`} />
         </div>

         <h2 className="mt-8 text-lg font-semibold text-[#16213e]">Needs a look</h2>
         <p className="text-xs text-slate-500">Questions that failed, were only partly answered (for example refused because of permissions) or were marked not helpful.</p>
         <Card className="mt-3 overflow-x-auto p-0">
            {attention.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500" data-testid="ai-usage-empty">Nothing to review in this period.</p> : (
               <table className="w-full text-left text-sm" data-testid="ai-usage-attention">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">When</th><th className="px-5 py-3">Who</th><th className="px-5 py-3">Question</th><th className="px-5 py-3">Outcome</th><th className="px-5 py-3">Sources</th></tr></thead>
                  <tbody>
                     {attention.map((row) => (
                        <tr key={row.id} className="border-b border-slate-50 align-top last:border-0">
                           <td className="whitespace-nowrap px-5 py-3 text-slate-500">{row.createdAt.toLocaleString()}</td>
                           <td className="px-5 py-3">{row.user.fullName}</td>
                           <td className="max-w-md px-5 py-3 text-slate-700">{row.question}</td>
                           <td className="px-5 py-3">
                              {row.status !== "SUCCESS" && <Badge variant={row.status === "FAILED" ? "danger" : "warning"}>{row.status === "FAILED" ? "Failed" : "Partial"}</Badge>}{" "}
                              {row.feedback === "DOWN" && <Badge variant="danger">Not helpful</Badge>}
                           </td>
                           <td className="px-5 py-3 text-xs text-slate-500">{(() => { try { return (JSON.parse(row.toolsInvoked) as string[]).join(", "); } catch { return ""; } })()}</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            )}
         </Card>
      </div>
   );
}
