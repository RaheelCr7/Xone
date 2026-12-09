"use client";
import { useRef } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";

export default function GlimpseEmployees({ project, month, people }: { project: string; month: string; people: { id: number; name: string; role: string }[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" onClick={() => dialog.current?.showModal()} aria-label={`View ${people.length} employees on ${project} in ${month}`} aria-haspopup="dialog" className="mx-auto flex min-h-11 w-full max-w-24 items-center justify-center gap-2 rounded-lg border border-primary/20 bg-primary-soft px-3 text-primary transition hover:border-primary hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4" aria-hidden><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 20v-2a6 6 0 0 0-3-5" /></svg>
      <span className="text-lg font-bold tabular-nums">{people.length}</span><span aria-hidden className="text-sm">›</span>
    </button>
    <dialog ref={dialog} aria-label={`${project} employees in ${month}`} className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-surface p-0 text-ink shadow-2xl backdrop:bg-slate-950/40" onClick={event => { if (event.target === dialog.current) { const bounds = dialog.current.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current.close(); } }}>
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
        <div><h2 className="text-xl font-bold">{project}</h2><p className="mt-1 text-sm text-slate-600">{month} · {people.length} {people.length === 1 ? "employee" : "employees"}</p></div>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close employee list" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-xl text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-primary">×</button>
      </div>
      <div className="p-5"><table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs font-semibold text-slate-500"><th scope="col" className="pb-3 pr-4">Employee</th><th scope="col" className="pb-3">Employee role</th></tr></thead><tbody>{people.map(person => <tr key={person.id} className="border-b border-slate-100 last:border-0"><td className="py-3 pr-4"><Link href={`/resources/${person.id}`} className="flex items-center gap-3 font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"><Avatar name={person.name} size={30} /><span>{person.name}</span></Link></td><td className="py-3 text-slate-600">{person.role}</td></tr>)}</tbody></table></div>
      <div className="flex justify-end border-t border-slate-200 px-5 py-4"><button type="button" onClick={() => dialog.current?.close()} className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Done</button></div>
    </dialog>
  </>;
}
