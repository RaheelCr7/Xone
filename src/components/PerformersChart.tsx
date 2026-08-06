"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function PerformersChart({
  items,
  color = "#171717",
}: {
  items: { name: string; value: number }[];
  color?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-neutral-400">
        Not enough data yet.
      </div>
    );
  }

  return (
    <div style={{ height: Math.max(items.length * 48, 100) }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={items}
          layout="vertical"
          margin={{ top: 4, right: 24, bottom: 4, left: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
          <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: "#737373" }} />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            interval={0}
            tick={{ fontSize: 12, fill: "#404040" }}
          />
          <Tooltip
            formatter={(value) => [`${Math.round(Number(value))}%`, "Score"]}
            contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: "#e5e5e5" }}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={16}>
            {items.map((item) => (
              <Cell key={item.name} fill={color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
