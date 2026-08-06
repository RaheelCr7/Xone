"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function PerformersChart({
  items,
  colorFrom = "#38bdf8",
  colorTo = "#14b8a6",
}: {
  items: { name: string; value: number }[];
  colorFrom?: string;
  colorTo?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-slate-400">
        Not enough data yet.
      </div>
    );
  }

  const gradientId = `bar-fill-${colorFrom.replace("#", "")}-${colorTo.replace("#", "")}`;

  return (
    <div style={{ height: Math.max(items.length * 48, 100) }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={items}
          layout="vertical"
          margin={{ top: 4, right: 24, bottom: 4, left: 4 }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={colorFrom} />
              <stop offset="100%" stopColor={colorTo} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef1f7" horizontal={false} />
          <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            interval={0}
            tick={{ fontSize: 12, fill: "#475569" }}
          />
          <Tooltip
            formatter={(value) => [`${Math.round(Number(value))}%`, "Score"]}
            contentStyle={{ fontSize: 12, borderRadius: 12, border: "none", boxShadow: "0 4px 20px rgba(15,23,42,0.12)" }}
          />
          <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={16} fill={`url(#${gradientId})`} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
