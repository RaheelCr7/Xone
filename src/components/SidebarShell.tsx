"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import NavIcon from "@/components/NavIcon";
import NavUserMenu from "@/components/NavUserMenu";
import NotificationBell, { type NotificationItem } from "@/components/NotificationBell";

export interface SidebarLinkItem {
  href: string;
  label: string;
  icon: string;
  badge?: number;
}

export interface SidebarGroup {
  label: string;
  items: SidebarLinkItem[];
}

export default function SidebarShell({
  groups,
  fullName,
  roleLabel,
  imageUrl,
  notifications,
  unreadCount,
  notificationUnavailable,
  logoutAction,
  children,
}: {
  groups: SidebarGroup[];
  fullName: string;
  roleLabel: string;
  imageUrl?: string;
  notifications: NotificationItem[];
  unreadCount: number;
  notificationUnavailable?: boolean;
  logoutAction: () => void;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  function toggle() {
    // Desktop (lg+) and mobile use the same button for two different concepts —
    // icon-only collapse vs. a full-width off-canvas drawer — so route the click
    // based on actual viewport width rather than flipping both together, which
    // let a stale `collapsed=true` from a desktop click hide labels in the mobile
    // drawer later (or vice versa) regardless of which one the button should
    // control at the current size.
    const isDesktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      setCollapsed((v) => !v);
    } else {
      setMobileOpen((v) => !v);
    }
  }

  function closeMobile() {
    setMobileOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-[#eef1f7]">
      <div
        onClick={closeMobile}
        className={`fixed inset-0 z-40 bg-slate-900/40 transition-opacity duration-300 lg:hidden ${
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-[#16213e] transition-all duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          collapsed ? "lg:w-20" : "lg:w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex h-16 shrink-0 items-center gap-2 px-4">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-sm font-bold text-white">
            X
          </span>
          {!collapsed && (
            <span className="whitespace-nowrap text-sm font-bold text-white lg:inline">XOne</span>
          )}
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          {groups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-white/35">
                  {group.label}
                </p>
              )}
              <div className="mt-2 space-y-0.5">
                {group.items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={closeMobile}
                      title={collapsed ? item.label : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"
                      } ${collapsed ? "justify-center" : ""}`}
                    >
                      <NavIcon id={item.icon} className="h-5 w-5 shrink-0" />
                      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                      {!collapsed && item.badge ? (
                        <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {item.badge}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 bg-white px-4 shadow-[0_2px_24px_rgba(15,23,42,0.06)] lg:px-6">
          <button
            type="button"
            onClick={toggle}
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 shrink-0 flex-col items-center justify-center gap-[5px] rounded-full transition hover:bg-slate-100 active:scale-90"
          >
            <span
              className={`block h-0.5 w-5 rounded-full bg-[#16213e] transition-all duration-300 ease-out ${
                mobileOpen ? "translate-y-[7px] rotate-45" : ""
              }`}
            />
            <span
              className={`block h-0.5 rounded-full bg-[#16213e] transition-all duration-200 ease-out ${
                collapsed && !mobileOpen ? "w-3.5" : "w-5"
              } ${mobileOpen ? "scale-x-0 opacity-0" : "scale-x-100 opacity-100"}`}
            />
            <span
              className={`block h-0.5 w-5 rounded-full bg-[#16213e] transition-all duration-300 ease-out ${
                mobileOpen ? "-translate-y-[7px] -rotate-45" : ""
              }`}
            />
          </button>

          <form action="/search" role="search" className="hidden min-w-0 max-w-xs flex-1 sm:block">
            <input
              name="q"
              type="search"
              placeholder="Search people, projects…"
              aria-label="Search"
              className="w-full rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:outline-none"
            />
          </form>

          <div className="flex flex-1 items-center justify-end gap-1">
            {notificationUnavailable && <span role="status" className="text-xs text-amber-700">Notifications unavailable</span>}
            <NotificationBell notifications={notifications} unreadCount={unreadCount} />
            <NavUserMenu fullName={fullName} roleLabel={roleLabel} imageUrl={imageUrl} logoutAction={logoutAction} />
            <form action={logoutAction}>
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4.5 w-4.5">
                  <path
                    fillRule="evenodd"
                    d="M3 4.25A2.25 2.25 0 015.25 2h5.5A2.25 2.25 0 0113 4.25v2a.75.75 0 01-1.5 0v-2a.75.75 0 00-.75-.75h-5.5a.75.75 0 00-.75.75v11.5c0 .414.336.75.75.75h5.5a.75.75 0 00.75-.75v-2a.75.75 0 011.5 0v2A2.25 2.25 0 0110.75 18h-5.5A2.25 2.25 0 013 15.75V4.25z"
                    clipRule="evenodd"
                  />
                  <path
                    fillRule="evenodd"
                    d="M6 10a.75.75 0 01.75-.75h9.19l-2.72-2.72a.75.75 0 111.06-1.06l4 4a.75.75 0 010 1.06l-4 4a.75.75 0 11-1.06-1.06l2.72-2.72H6.75A.75.75 0 016 10z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            </form>
          </div>
        </header>

        <main className="flex-1">
          <div key={pathname} className="animate-page-in">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
