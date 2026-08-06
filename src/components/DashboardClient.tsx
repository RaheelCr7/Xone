"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import TrendChart from "@/components/TrendChart";
import PerformersChart from "@/components/PerformersChart";
import type { DashboardPerson, DashboardScoreRow } from "@/lib/dashboard";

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
    const byWeek = new Map<string, { sum: number; count: number }>();
    for (const s of filteredScores) {
      const bucket = byWeek.get(s.isoWeek) ?? { sum: 0, count: 0 };
      bucket.sum += s.averagePercent;
      bucket.count += 1;
      byWeek.set(s.isoWeek, bucket);
    }
    return Array.from(byWeek.entries())
      .map(([isoWeek, { sum, count }]) => ({ isoWeek, percent: sum / count }))
      .sort((a, b) => (a.isoWeek < b.isoWeek ? -1 : 1))
      .slice(-TREND_WEEK_LIMIT);
  }, [filteredScores]);

  const latestByPerson = useMemo(() => {
    const latest = new Map<number, DashboardScoreRow>();
    for (const s of filteredScores) {
      const current = latest.get(s.targetUserId);
      if (!current || s.isoWeek > current.isoWeek) latest.set(s.targetUserId, s);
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

  return (
    <div>
      {managers.length > 0 && (
        <div className="flex items-center gap-2">
          <label className="text-sm text-neutral-600">Team:</label>
          <select
            value={managerFilter}
            onChange={(e) => setManagerFilter(e.target.value)}
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          >
            <option value="all">Everyone in my scope</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
                {m.id === currentUserId ? " (me)" : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Average score over time</h2>
        <div className="mt-3">
          <TrendChart data={weeklyTrend} />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-neutral-900">Best performers</h2>
          <div className="mt-3">
            <PerformersChart items={best} color="#16a34a" />
          </div>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-neutral-900">Needs attention</h2>
          <div className="mt-3">
            <PerformersChart items={worst} color="#dc2626" />
          </div>
        </div>
      </div>

      <div className="mt-6 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Designation</th>
              <th className="px-3 py-2">Latest week</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {filteredPeople.map((person) => {
              const latest = latestByPerson.get(person.id);
              return (
                <tr key={person.id} className="border-b border-neutral-100">
                  <td className="px-3 py-2 font-medium text-neutral-900">
                    {person.fullName}
                    {person.id === currentUserId && <span className="ml-1 text-xs text-neutral-400">(you)</span>}
                  </td>
                  <td className="px-3 py-2 text-neutral-600">{person.roleName ?? "—"}</td>
                  <td className="px-3 py-2 text-neutral-600">{person.designationName ?? "—"}</td>
                  <td className="px-3 py-2 text-neutral-600">
                    {latest ? `${latest.isoWeek} (${Math.round(latest.averagePercent)}%)` : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`/dashboard/${person.id}`} className="text-xs text-neutral-900 underline">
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
