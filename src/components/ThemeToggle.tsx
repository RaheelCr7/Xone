"use client";

import { useEffect, useState } from "react";

type Preference = "light" | "dark" | "system";

const STORAGE_KEY = "xone-theme";
const OPTIONS: { value: Preference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Auto" },
];

function readPreference(): Preference {
  if (typeof window === "undefined") return "system";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {}
  return "system";
}

function apply(preference: Preference) {
  const dark = preference === "dark" || (preference === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

/** Light / Dark / Auto (match device). The choice is remembered on this browser. */
export default function ThemeToggle() {
  const [preference, setPreference] = useState<Preference>(readPreference);

  useEffect(() => {
    if (preference !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference]);

  function choose(next: Preference) {
    setPreference(next);
    try {
      if (next === "system") window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    apply(next);
  }

  return (
    <div role="radiogroup" aria-label="Colour theme" className="flex rounded-lg bg-slate-100 p-0.5">
      {OPTIONS.map((option) => {
        const selected = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => choose(option.value)}
            className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              selected ? "bg-surface text-ink shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
