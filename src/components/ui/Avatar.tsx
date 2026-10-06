"use client";

import { useState } from "react";

const PALETTE = ["#0ea5e9", "#14b8a6", "#6366f1", "#f59e0b", "#ec4899", "#8b5cf6"];

function colorFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export default function Avatar({
  name,
  size = 36,
  imageUrl,
}: {
  name: string;
  size?: number;
  imageUrl?: string;
}) {
  const [errored, setErrored] = useState(false);

  if (imageUrl && !errored) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={name}
        onError={() => setErrored(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-surface"
      style={{ width: size, height: size, fontSize: size * 0.4, backgroundImage: `linear-gradient(135deg, ${colorFor(name)}, color-mix(in srgb, ${colorFor(name)} 70%, #4f46e5))` }}
    >
      {initialsOf(name)}
    </div>
  );
}
