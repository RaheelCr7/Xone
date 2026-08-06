"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function TrendChart({
  data,
  color = "#171717",
}: {
  data: { isoWeek: string; percent: number }[];
  color?: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-neutral-400">
        No approved scores yet.
      </div>
    );
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
          <XAxis dataKey="isoWeek" tick={{ fontSize: 11, fill: "#737373" }} tickMargin={8} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#737373" }} width={36} />
          <Tooltip
            formatter={(value) => [`${Math.round(Number(value))}%`, "Score"]}
            contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: "#e5e5e5" }}
          />
          <Line
            type="monotone"
            dataKey="percent"
            stroke={color}
            strokeWidth={2}
            dot={{ r: 3 }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
