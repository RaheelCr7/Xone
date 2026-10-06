"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";

interface SavedView {
   name: string;
   query: string;
}

const KEY = "xone-board-views";
const listeners = new Set<() => void>();
let cache: { raw: string | null; views: SavedView[] } = { raw: null, views: [] };

function readViews(): SavedView[] {
   let raw: string | null = null;
   try {
      raw = window.localStorage.getItem(KEY);
   } catch {}
   if (raw === cache.raw) return cache.views;
   let views: SavedView[] = [];
   try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) views = parsed.filter((v): v is SavedView => typeof v?.name === "string" && typeof v?.query === "string");
   } catch {}
   cache = { raw, views };
   return views;
}

function writeViews(views: SavedView[]) {
   try {
      window.localStorage.setItem(KEY, JSON.stringify(views));
   } catch {}
   listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
   listeners.add(listener);
   return () => listeners.delete(listener);
};
const EMPTY: SavedView[] = [];

/** Named filter combinations kept in this browser only; a view is just the page's query string. */
export default function SavedBoardFilters({ currentQuery }: { currentQuery: string }) {
   const views = useSyncExternalStore(subscribe, readViews, () => EMPTY);
   const [naming, setNaming] = useState(false);
   const [name, setName] = useState("");
   const canSave = currentQuery.length > 0 && !views.some((v) => v.query === currentQuery);

   function save() {
      const trimmed = name.trim().slice(0, 40);
      if (!trimmed) return;
      writeViews([...views.filter((v) => v.name !== trimmed), { name: trimmed, query: currentQuery }].slice(-8));
      setName("");
      setNaming(false);
   }

   if (views.length === 0 && !canSave) return null;

   return (
      <div className="flex flex-wrap items-center gap-2" data-testid="saved-views">
         <span className="text-xs font-medium text-slate-400">Saved views</span>
         {views.map((view) => (
            <span key={view.name} className={`inline-flex items-center rounded-full text-xs font-medium ${view.query === currentQuery ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}>
               <Link href={`/resources?${view.query}`} className="rounded-full py-1 pl-3 pr-1.5 hover:opacity-80">{view.name}</Link>
               <button type="button" aria-label={`Remove saved view ${view.name}`} onClick={() => writeViews(views.filter((v) => v.name !== view.name))} className="rounded-full py-1 pl-0.5 pr-2 opacity-60 hover:opacity-100">×</button>
            </span>
         ))}
         {canSave && !naming && (
            <button type="button" onClick={() => setNaming(true)} className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50">+ Save this view</button>
         )}
         {canSave && naming && (
            <form onSubmit={(event) => { event.preventDefault(); save(); }} className="flex items-center gap-1.5 animate-pop-in">
               <input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="Name this view" aria-label="View name" className="h-7 rounded-lg border border-slate-200 bg-surface px-2 text-xs" />
               <button type="submit" className="h-7 rounded-lg bg-primary px-2.5 text-xs font-medium text-on-primary">Save</button>
               <button type="button" onClick={() => setNaming(false)} className="h-7 px-1.5 text-xs text-slate-500">Cancel</button>
            </form>
         )}
      </div>
   );
}
