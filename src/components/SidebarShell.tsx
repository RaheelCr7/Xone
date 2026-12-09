"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import NavIcon from "@/components/NavIcon";
import NavUserMenu from "@/components/NavUserMenu";
import NotificationBell, { type NotificationItem } from "@/components/NotificationBell";

const PIN_KEY = "xone-sidebar-pinned";
const PIN_EVENT = "xone-sidebar-pin-change";

function subscribePinned(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(PIN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PIN_EVENT, onChange);
  };
}

function readPinned(): boolean {
  try {
    return localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}

export interface SidebarLinkItem {
  href: string;
  label: string;
  icon: string;
  badge?: number;
  /** Highlight only on this exact path (for an entry whose path is a prefix of sibling entries). */
  exact?: boolean;
  /** Filters (from the URL) that follow the person when they click this entry. */
  carry?: string[];
  /** A different app on the same host (for example the IT Service Desk): a plain link, not a client-side route. */
  external?: boolean;
}

export interface SidebarGroup {
  label: string;
  icon: string;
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
  const pinned = useSyncExternalStore(subscribePinned, readPinned, () => false);
  const [hovered, setHovered] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);

  function setPinnedPersist(next: boolean) {
    try {
      localStorage.setItem(PIN_KEY, next ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event(PIN_EVENT));
  }

  // The rail opens over the page on hover (desktop with a real pointer only) and closes shortly after the pointer leaves.
  function hoverCapable() {
    return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (min-width: 1024px)").matches;
  }
  function openRail() {
    if (!hoverCapable()) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHovered(true), 120);
  }
  function closeRail() {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHovered(false), 220);
  }
  const expanded = pinned || hovered;
  const compact = !expanded;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const itemActive = (item: SidebarLinkItem) => (item.exact ? pathname === item.href : isActive(item.href));
  const hrefFor = (item: SidebarLinkItem) => {
    if (!item.carry) return item.href;
    const kept = new URLSearchParams();
    for (const key of item.carry) {
      const value = searchParams.get(key);
      if (value) kept.set(key, value);
    }
    return kept.size ? `${item.href}?${kept}` : item.href;
  };
  // A group is open when it holds the current page (or is a top group), unless the person toggled it.
  const isOpen = (group: SidebarGroup, index: number) =>
    manualOpen[group.label] ?? (index < 2 || group.items.some((item) => itemActive(item)));

  function toggle() {
    // Desktop pins/unpins the rail; mobile opens the off-canvas drawer.
    const isDesktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      setPinnedPersist(!pinned);
    } else {
      setMobileOpen((v) => !v);
    }
  }

  function closeMobile() {
    setMobileOpen(false);
  }

  return (
    <div className="app-canvas flex min-h-screen">
      <div
        onClick={closeMobile}
        className={`fixed inset-0 z-40 bg-slate-900/40 transition-opacity duration-300 lg:hidden ${
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <div aria-hidden className={`hidden shrink-0 transition-[width] duration-300 ease-out lg:block ${pinned ? "lg:w-64" : "lg:w-[68px]"}`} />

      <aside
        onMouseEnter={openRail}
        onMouseLeave={closeRail}
        onFocus={() => hoverCapable() && setHovered(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closeRail();
        }}
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col sidebar-surface shadow-[1px_0_0_rgba(255,255,255,0.04)] transition-all duration-300 ease-out lg:translate-x-0 ${
          compact ? "lg:w-[68px]" : "lg:w-64"
        } ${expanded && !pinned ? "lg:shadow-[10px_0_40px_rgba(0,0,0,0.35)]" : ""} ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex h-16 shrink-0 items-center gap-2 overflow-hidden px-4">
          <Link href="/home" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg" aria-label="XD Resource Portal home" onClick={closeMobile}>
            <Image src="/brand/logo-mark.svg" alt="" width={36} height={28} priority className="h-7 w-9 shrink-0" />
            <span className={`min-w-0 flex-1 leading-tight ${compact ? "lg:hidden" : ""}`}>
              <span className="block whitespace-nowrap text-sm font-semibold tracking-tight text-white">XD Resource Portal</span>
              <span className="block whitespace-nowrap text-[11px] text-white/70">Xpert Digital</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setPinnedPersist(!pinned)}
            aria-pressed={pinned}
            aria-label={pinned ? "Unpin menu" : "Pin menu open"}
            title={pinned ? "Unpin menu" : "Keep menu open"}
            className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg transition hover:bg-white/10 ${compact ? "lg:hidden" : "lg:flex"} ${pinned ? "bg-white/15 text-white" : "text-white/50"}`}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 transition-transform ${pinned ? "" : "rotate-45"}`} aria-hidden>
              <path d="M7.5 2.5a.75.75 0 00-.53 1.28l.28.28v4.09L5.2 10.2a.75.75 0 00.55 1.3H9.25v4.75a.75.75 0 001.5 0V11.5h3.5a.75.75 0 00.55-1.3l-2.05-2.05V4.06l.28-.28a.75.75 0 00-.53-1.28h-5z" />
            </svg>
          </button>
        </div>

        <nav className="flex-1 space-y-3 overflow-y-auto px-3 py-4">
          {groups.map((group, index) => {
            const open = isOpen(group, index);
            const hasActive = group.items.some((item) => itemActive(item));
            const groupBadge = group.items.reduce((sum, item) => sum + (item.badge ?? 0), 0);
            return (
              <div key={group.label}>
                <button
                  type="button"
                  title={group.label}
                  aria-label={group.label}
                  onClick={() => {
                    setHovered(true);
                    setManualOpen((prev) => ({ ...prev, [group.label]: true }));
                  }}
                  className={`relative hidden h-11 w-full items-center justify-center rounded-xl transition ${compact ? "lg:flex" : ""} ${
                    hasActive ? "bg-gradient-to-r from-white/[0.16] to-white/[0.04] text-white" : "text-white/75 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <NavIcon id={group.icon} className="h-5 w-5" />
                  {groupBadge > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-rose-500" aria-hidden />}
                </button>
                <div className={compact ? "lg:hidden" : ""}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setManualOpen((prev) => ({ ...prev, [group.label]: !open }))}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/65 transition hover:text-white/70"
                  >
                    <span className="flex items-center gap-1.5">
                      {group.label}
                      {!open && hasActive && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />}
                    </span>
                    <svg viewBox="0 0 20 20" fill="currentColor" className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} aria-hidden>
                      <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.293l3.71-4.062a.75.75 0 111.08 1.04l-4.25 4.65a.75.75 0 01-1.08 0l-4.25-4.65a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                    </svg>
                  </button>
                <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                  <div className="overflow-hidden">
                    <div className="mt-1 space-y-0.5">
                      {group.items.map((item) => {
                        const active = itemActive(item);
                        const LinkTag = item.external ? "a" : Link;
                        return (
                          <LinkTag
                            key={item.href}
                            href={item.external ? item.href : hrefFor(item)}
                            aria-current={active ? "page" : undefined}
                            onClick={closeMobile}
                            tabIndex={open ? undefined : -1}
                            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                              active
                                ? "bg-gradient-to-r from-white/[0.16] to-white/[0.04] text-white before:absolute before:-left-3 before:bottom-2 before:top-2 before:w-1 before:rounded-r-full before:bg-brand-green"
                                : "text-white/75 hover:bg-white/[0.06] hover:text-white"
                            }`}
                          >
                            <NavIcon id={item.icon} className={`h-5 w-5 shrink-0 transition ${active ? "text-brand-cyan-light" : "group-hover:scale-110"}`} />
                            <span className="flex-1 truncate">{item.label}</span>
                            {item.badge ? (
                              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                {item.badge}
                              </span>
                            ) : null}
                          </LinkTag>
                        );
                      })}
                    </div>
                  </div>
                </div>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 bg-surface/80 px-4 shadow-[var(--shadow-card)] backdrop-blur-md lg:px-6">
          <button
            type="button"
            onClick={toggle}
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 shrink-0 flex-col items-center justify-center gap-[5px] rounded-full transition hover:bg-slate-100 active:scale-90"
          >
            <span
              className={`block h-0.5 w-5 rounded-full bg-ink transition-all duration-300 ease-out ${
                mobileOpen ? "translate-y-[7px] rotate-45" : ""
              }`}
            />
            <span
              className={`block h-0.5 rounded-full bg-ink transition-all duration-200 ease-out ${
                !pinned && !mobileOpen ? "w-3.5" : "w-5"
              } ${mobileOpen ? "scale-x-0 opacity-0" : "scale-x-100 opacity-100"}`}
            />
            <span
              className={`block h-0.5 w-5 rounded-full bg-ink transition-all duration-300 ease-out ${
                mobileOpen ? "-translate-y-[7px] -rotate-45" : ""
              }`}
            />
          </button>

          <form action="/search" role="search" className="relative hidden min-w-0 max-w-sm flex-1 sm:block">
            <svg viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden>
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.45 4.39l3.58 3.58a.75.75 0 11-1.06 1.06l-3.58-3.58A7 7 0 012 9z" clipRule="evenodd" />
            </svg>
            <input
              ref={searchRef}
              name="q"
              type="search"
              placeholder="Search people, projects…"
              aria-label="Search"
              className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-10 pr-16 text-sm text-slate-700 transition placeholder:text-slate-400 focus:border-sky-400 focus:bg-surface focus:shadow-[0_0_0_4px_rgba(99,102,241,0.12)] focus:outline-none"
            />
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-slate-200 bg-surface px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-400 lg:block">Ctrl K</kbd>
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
