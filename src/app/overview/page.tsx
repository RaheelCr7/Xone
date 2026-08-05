import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getVisibleScopeUserIds } from "@/lib/hierarchy";
import { computeWarningStatuses } from "@/lib/warnings";
import WarningBadge from "@/components/WarningBadge";

const ROLE_LABEL: Record<string, string> = {
  DELIVERY_HEAD: "Delivery Head",
  DEV_MANAGER: "Dev Manager",
  TEAM_LEAD: "Team Lead",
  DEVELOPER: "Developer",
};

export default async function OverviewPage() {
  const user = await requireUser();
  const canSeeOverview = user.role === "DEV_MANAGER" || user.role === "DELIVERY_HEAD" || user.isAdmin;
  if (!canSeeOverview) redirect("/");

  const scopeIds = await getVisibleScopeUserIds(user);
  const people = await prisma.user.findMany({
    where: { id: { in: scopeIds }, isActive: true },
    include: { designation: true },
    orderBy: [{ role: "asc" }, { fullName: "asc" }],
  });

  const latestScores = await prisma.weeklyScore.findMany({
    where: { targetUserId: { in: scopeIds } },
    orderBy: [{ targetUserId: "asc" }, { isoWeek: "desc" }],
  });
  const latestByUserId = new Map<number, (typeof latestScores)[number]>();
  for (const score of latestScores) {
    if (!latestByUserId.has(score.targetUserId)) latestByUserId.set(score.targetUserId, score);
  }

  const warningStatuses = await computeWarningStatuses(people.map((p) => ({ id: p.id, role: p.role })));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Full overview</h1>
      <p className="mt-1 text-sm text-neutral-500">Everyone in your scope, with drill-in detail.</p>

      <div className="mt-6 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Designation</th>
              <th className="px-3 py-2">Latest week</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const latest = latestByUserId.get(person.id);
              return (
                <tr key={person.id} className="border-b border-neutral-100">
                  <td className="px-3 py-2 font-medium text-neutral-900">
                    {person.fullName}
                    {person.id === user.id && <span className="ml-1 text-xs text-neutral-400">(you)</span>}
                  </td>
                  <td className="px-3 py-2 text-neutral-600">{ROLE_LABEL[person.role]}</td>
                  <td className="px-3 py-2 text-neutral-600">{person.designation?.name ?? "—"}</td>
                  <td className="px-3 py-2 text-neutral-600">
                    {latest ? `${latest.isoWeek} (${Math.round(latest.averagePercent)}%)` : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <WarningBadge status={warningStatuses.get(person.id) ?? null} />
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`/overview/${person.id}`} className="text-xs text-neutral-900 underline">
                      View history
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
