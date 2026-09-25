"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import Avatar from "@/components/ui/Avatar";
import WarningBadge from "@/components/WarningBadge";
import SearchableSelect from "@/components/ui/SearchableSelect";
import Skeleton from "@/components/ui/Skeleton";
import type { DashboardPerson, DashboardScoreRow } from "@/lib/dashboard";

const TrendChart = dynamic(() => import("@/components/TrendChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full" />,
});
const PerformersChart = dynamic(() => import("@/components/PerformersChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full" />,
});
const GaugeChart = dynamic(() => import("@/components/GaugeChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-32 w-32 rounded-full" />,
});

const TREND_WEEK_LIMIT = 12;

function buildSubtree(rootId: number, childrenOf: Map<number, number[]>): Set<number> {
  const visible = new Set<number>();
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visible.has(id)) continue;
    visible.add(id);
    for (const childId of childrenOf.get(id) ?? []) queue.push(childId);
  }
  return visible;
}

export default function DashboardClient({
  currentUserId,
  people,
  scores,
}: {
  currentUserId: number;
  people: DashboardPerson[];
  scores: DashboardScoreRow[];
}) {
  const [managerFilter, setManagerFilter] = useState<string>("all");

  const childrenOf = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const p of people) {
      if (p.reportsToId == null) continue;
      const list = map.get(p.reportsToId) ?? [];
      list.push(p.id);
      map.set(p.reportsToId, list);
    }
    return map;
  }, [people]);

  const managers = useMemo(
    () => people.filter((p) => childrenOf.has(p.id)),
    [people, childrenOf],
  );

  const visibleIds = useMemo(() => {
    if (managerFilter === "all") return new Set(people.map((p) => p.id));
    return buildSubtree(Number(managerFilter), childrenOf);
  }, [managerFilter, people, childrenOf]);

  const filteredPeople = useMemo(
    () => people.filter((p) => visibleIds.has(p.id)),
    [people, visibleIds],
  );

  const filteredScores = useMemo(
    () => scores.filter((s) => visibleIds.has(s.targetUserId)),
    [scores, visibleIds],
  );

  const weeklyTrend = useMemo(() => {
    const byWeek = new Map<string, { sum: number; count: number; label: string; start: Date }>();
    for (const s of filteredScores) {
      const bucket = byWeek.get(s.periodKey) ?? { sum: 0, count: 0, label: s.isoWeek, start: s.periodStart };
      bucket.sum += s.averagePercent;
      bucket.count += 1;
      byWeek.set(s.periodKey, bucket);
    }
    return Array.from(byWeek.entries())
      .map(([, { sum, count, label, start }]) => ({ isoWeek: label, percent: sum / count, start }))
      .sort((a, b) => a.start.getTime() - b.start.getTime())
      .slice(-TREND_WEEK_LIMIT);
  }, [filteredScores]);

  const latestByPerson = useMemo(() => {
    const latest = new Map<number, DashboardScoreRow>();
    for (const s of filteredScores) {
      const current = latest.get(s.targetUserId);
      if (!current || s.periodStart > current.periodStart) latest.set(s.targetUserId, s);
    }
    return latest;
  }, [filteredScores]);

  const ranked = useMemo(() => {
    return filteredPeople
      .map((p) => ({ person: p, score: latestByPerson.get(p.id) }))
      .filter((row): row is { person: DashboardPerson; score: DashboardScoreRow } => !!row.score)
      .sort((a, b) => b.score.averagePercent - a.score.averagePercent);
  }, [filteredPeople, latestByPerson]);

  const best = ranked.slice(0, 5).map((r) => ({ name: r.person.fullName, value: r.score.averagePercent }));
  const worst = ranked
    .slice(-5)
    .reverse()
    .map((r) => ({ name: r.person.fullName, value: r.score.averagePercent }));

  const policyApplicable = filteredPeople.filter(
    (p) => p.warningStatus != null && p.warningStatus !== "NO_DATA",
  );
  const onTrackCount = policyApplicable.filter((p) => p.warningStatus === "ON_TRACK").length;
  const needsAttentionCount = policyApplicable.filter(
    (p) => p.warningStatus === "CAUTION" || p.warningStatus === "REVIEW_TRIGGERED",
  ).length;
  const onTrackPercent = policyApplicable.length > 0 ? (onTrackCount / policyApplicable.length) * 100 : 0;
  const latestTeamAverage = weeklyTrend.length > 0 ? weeklyTrend[weeklyTrend.length - 1].percent : null;
  const previousTeamAverage = weeklyTrend.length > 1 ? weeklyTrend[weeklyTrend.length - 2].percent : null;
  const teamDelta =
    latestTeamAverage != null && previousTeamAverage != null
      ? Math.round(latestTeamAverage - previousTeamAverage)
      : null;

  return (
    <div>
      {managers.length > 0 && (
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-slate-500">Team:</label>
          <SearchableSelect
            value={managerFilter}
            onChange={setManagerFilter}
            className="w-56"
            options={[
              { value: "all", label: "Everyone in my scope" },
              ...managers.map((m) => ({
                value: String(m.id),
                label: `${m.fullName}${m.id === currentUserId ? " (me)" : ""}`,
              })),
            ]}
          />
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard
          dark
          label="Team average"
          value={latestTeamAverage != null ? `${Math.round(latestTeamAverage)}%` : "—"}
          delta={teamDelta != null ? `${teamDelta >= 0 ? "+" : ""}${teamDelta}%` : undefined}
          caption={teamDelta != null ? "vs previous week" : undefined}
        />
        <Card className="flex flex-col items-center justify-center">
          <p className="self-start text-sm font-medium text-slate-500">On track</p>
          <GaugeChart
            percent={onTrackPercent}
            centerValue={`${onTrackCount}/${policyApplicable.length}`}
            centerLabel="on track"
          />
        </Card>
        <StatCard
          label="Needs attention"
          value={needsAttentionCount}
          deltaVariant={needsAttentionCount > 0 ? "danger" : "success"}
          delta={needsAttentionCount > 0 ? "Review soon" : "All clear"}
        />
      </div>

      <Card className="mt-4">
        <h2 className="text-sm font-semibold text-[#16213e]">Average score over time</h2>
        <div className="mt-3">
          <TrendChart data={weeklyTrend} />
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold text-[#16213e]">Best performers</h2>
          <div className="mt-3">
            <PerformersChart items={best} colorFrom="#4ade80" colorTo="#16a34a" />
          </div>
        </Card>
        <Card>
          <h2 className="text-sm font-semibold text-[#16213e]">Needs attention</h2>
          <div className="mt-3">
            <PerformersChart items={worst} colorFrom="#fb7185" colorTo="#e11d48" />
          </div>
        </Card>
      </div>

      <Card className="mt-4 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-5 py-3">Name</th>
              <th className="px-5 py-3">Staff role</th>
              <th className="px-5 py-3">Department</th>
              <th className="px-5 py-3">Latest week</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {filteredPeople.map((person) => {
              const latest = latestByPerson.get(person.id);
              return (
                <tr
                  key={person.id}
                  className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50"
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={person.fullName} size={28} imageUrl={person.imageUrl} />
                      <span className="font-medium text-[#16213e]">
                        {person.fullName}
                        {person.id === currentUserId && (
                          <span className="ml-1 text-xs font-normal text-slate-400">(you)</span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-slate-500">{person.roleName ?? "—"}</td>
                  <td className="px-5 py-3 text-slate-500">{person.departmentName ?? "—"}</td>
                  <td className="px-5 py-3 text-slate-500">
                    {latest ? `${latest.isoWeek} (${Math.round(latest.averagePercent)}%)` : "—"}
                  </td>
                  <td className="px-5 py-3">
                    <WarningBadge status={person.warningStatus} />
                  </td>
                  <td className="px-5 py-3">
                    <Link
                      href={`/dashboard/${person.id}`}
                      className="text-xs font-medium text-sky-600 hover:text-sky-800"
                    >
                      View history
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
