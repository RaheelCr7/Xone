import { requireUser } from "@/lib/auth";
import { getAttentionCentre, type AttentionItem } from "@/lib/insights/attentionCentre";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Link from "next/link";

export default async function AttentionCentrePage() {
   const user = await requireUser();
   const { critical, warnings, info, total, status, availability } = await getAttentionCentre(user);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Attention Centre</h1>
         <p className="mt-1 text-sm text-slate-500">
            What needs your attention across Performance and Resource Management.
         </p>
         {Object.entries(availability).filter(([, result]) => result.status === "UNAVAILABLE").map(([module, result]) => (
            <p key={module} role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{module}: {result.status === "UNAVAILABLE" ? result.reason : ""}</p>
         ))}

         {/* Summary */}
         <div className="mt-6 grid grid-cols-3 gap-4">
            <Card className="border-l-4 border-l-rose-500">
               <p className="text-sm font-medium text-rose-700">Critical</p>
               <p className="mt-1 text-2xl font-bold text-rose-600">{critical.length}</p>
            </Card>
            <Card className="border-l-4 border-l-amber-500">
               <p className="text-sm font-medium text-amber-700">Warnings</p>
               <p className="mt-1 text-2xl font-bold text-amber-600">{warnings.length}</p>
            </Card>
            <Card className="border-l-4 border-l-sky-500">
               <p className="text-sm font-medium text-sky-700">Info</p>
               <p className="mt-1 text-2xl font-bold text-sky-600">{info.length}</p>
            </Card>
         </div>

         {/* Critical Items */}
         {critical.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Critical</h2>
               <div className="mt-3 space-y-2">
                  {critical.map((item) => (
                     <AttentionCard key={item.id} item={item} variant="critical" />
                  ))}
               </div>
            </div>
         )}

         {/* Warning Items */}
         {warnings.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Warnings</h2>
               <div className="mt-3 space-y-2">
                  {warnings.map((item) => (
                     <AttentionCard key={item.id} item={item} variant="warning" />
                  ))}
               </div>
            </div>
         )}

         {/* Info Items */}
         {info.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Info</h2>
               <div className="mt-3 space-y-2">
                  {info.map((item) => (
                     <AttentionCard key={item.id} item={item} variant="info" />
                  ))}
               </div>
            </div>
         )}

         {/* Empty State */}
         {total === 0 && status === "AVAILABLE" && (
            <Card className="mt-6">
               <p className="text-sm text-slate-400">Nothing needs your attention right now. All clear!</p>
            </Card>
         )}
      </div>
   );
}

function AttentionCard({ item, variant }: { item: AttentionItem; variant: "critical" | "warning" | "info" }) {
   const borderClass = variant === "critical" ? "border-l-rose-500 bg-rose-50" : variant === "warning" ? "border-l-amber-500 bg-amber-50" : "border-l-sky-500 bg-sky-50";

   return (
      <div className={`rounded-xl px-4 py-3 border-l-4 ${borderClass}`}>
         <div className="flex items-start justify-between gap-3">
            <div className="flex-1">
               <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-slate-700">{item.title}</p>
                  <Badge variant="neutral">{item.category}</Badge>
               </div>
               <p className="mt-1 text-xs text-slate-500">{item.description}</p>
            </div>
            {item.actionUrl && (
               <Link href={item.actionUrl} className="shrink-0 text-xs font-medium text-sky-600 hover:text-sky-800">
                  View →
               </Link>
            )}
         </div>
      </div>
   );
}
