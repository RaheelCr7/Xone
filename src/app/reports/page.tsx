import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getVisibleScopeUserIds } from "@/lib/hierarchy";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";

export default async function ReportsPage() {
  const user = await requireUser();
  const scopeIds = await getVisibleScopeUserIds(user);

  const people = await prisma.user.findMany({
    where: { id: { in: scopeIds } },
    include: { role: true, designation: true },
    orderBy: { fullName: "asc" },
  });

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Reports</h1>
      <p className="mt-1 text-sm text-slate-500">
        Download weekly scoring history as CSV for anyone within your scope.
      </p>

      {people.length > 1 && (
        <Link
          href="/reports/csv"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          Download all (CSV)
        </Link>
      )}

      <Card className="mt-4 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} className="border-b border-slate-50 last:border-0">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={p.fullName} size={28} imageUrl={avatarUrl(p)} />
                    <span className="font-medium text-[#16213e]">
                      {p.fullName}
                      {p.id === user.id && <span className="ml-1 text-xs font-normal text-slate-400">(you)</span>}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-500">{p.role?.name ?? "Super Admin"}</td>
                <td className="px-4 py-3 text-slate-500">{p.designation?.name ?? "—"}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/reports/csv/${p.id}`}
                    className="text-xs font-medium text-sky-600 hover:text-sky-800"
                  >
                    Download CSV
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
