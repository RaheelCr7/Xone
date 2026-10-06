"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import ThemeToggle from "@/components/ThemeToggle";

export default function NavUserMenu({
  fullName,
  roleLabel,
  imageUrl,
  logoutAction,
}: {
  fullName: string;
  roleLabel: string;
  imageUrl?: string;
  logoutAction: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-2 transition hover:bg-slate-100"
      >
        <Avatar name={fullName} imageUrl={imageUrl} />
        <div className="hidden text-right leading-tight lg:block">
          <p className="text-sm font-semibold text-ink">{fullName}</p>
          <p className="text-xs text-slate-400">{roleLabel}</p>
        </div>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`hidden h-4 w-4 shrink-0 text-slate-400 transition-transform lg:block ${open ? "rotate-180" : ""}`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.293l3.71-4.062a.75.75 0 111.08 1.04l-4.25 4.65a.75.75 0 01-1.08 0l-4.25-4.65a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-56 rounded-2xl bg-surface p-2 shadow-[0_8px_32px_rgba(15,23,42,0.16)]">
          <div className="px-3 py-2 lg:hidden">
            <p className="text-sm font-semibold text-ink">{fullName}</p>
            <p className="text-xs text-slate-400">{roleLabel}</p>
          </div>
          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Personal details
          </Link>
          <div className="px-3 pb-2 pt-1">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Appearance</p>
            <ThemeToggle />
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
