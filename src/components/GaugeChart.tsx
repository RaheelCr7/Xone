"use client";

import { RadialBar, RadialBarChart, PolarAngleAxis, ResponsiveContainer } from "recharts";

export default function GaugeChart({
  percent,
  centerValue,
  centerLabel,
}: {
  percent: number;
  centerValue: string;
  centerLabel: string;
}) {
  const data = [{ value: percent, fill: "url(#gauge-gradient)" }];

  return (
    <div className="relative h-40 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart
          data={data}
          startAngle={180}
          endAngle={0}
          innerRadius="70%"
          outerRadius="100%"
          cy="90%"
        >
          <defs>
            <linearGradient id="gauge-gradient" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#2dd4bf" />
            </linearGradient>
          </defs>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar dataKey="value" cornerRadius={8} background={{ fill: "#eef1f7" }} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="absolute inset-x-0 bottom-2 flex flex-col items-center">
        <span className="text-2xl font-bold text-[#16213e]">{centerValue}</span>
        <span className="text-xs text-slate-400">{centerLabel}</span>
      </div>
    </div>
  );
}
