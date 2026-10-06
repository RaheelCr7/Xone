"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const MIME = "application/x-xone-person";

export type DragMode = "assign" | "move";

/** Where a drop leads: the person's own page with the Manage form already open. Nothing is saved by dropping. */
export function manageHref(userId: number, mode: DragMode, projectId?: number) {
   return `/resources/${userId}?manage=${mode}${projectId ? `&to=${projectId}` : ""}`;
}

/** A person you can drag onto a project. The name link is the keyboard / no-mouse way to reach the same form. */
export function DraggablePerson({ userId, name, mode, children }: { userId: number; name: string; mode: DragMode; children: ReactNode }) {
   const [dragging, setDragging] = useState(false);
   return (
      <div
         draggable
         onDragStart={(event: DragEvent) => {
            event.dataTransfer.setData(MIME, JSON.stringify({ userId, mode }));
            event.dataTransfer.effectAllowed = "move";
            setDragging(true);
         }}
         onDragEnd={() => setDragging(false)}
         className={`flex cursor-grab items-center gap-2 transition-opacity active:cursor-grabbing ${dragging ? "opacity-50" : ""}`}
         data-testid={`drag-person-${userId}`}
      >
         <span aria-hidden className="select-none text-slate-300" title="Drag onto a project">⋮⋮</span>
         {children}
         <Link
            href={manageHref(userId, mode)}
            aria-label={`${mode === "move" ? "Move" : "Assign"} ${name} to a project`}
            title={mode === "move" ? "Move to another project" : "Assign to a project"}
            className="ml-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
         >
            ⇄
         </Link>
      </div>
   );
}

/** A whole card you can drag onto a project; its own links stay clickable. */
export function DraggableCard({ userId, mode, className = "", children }: { userId: number; mode: DragMode; className?: string; children: ReactNode }) {
   const [dragging, setDragging] = useState(false);
   return (
      <div
         draggable
         onDragStart={(event: DragEvent) => {
            event.dataTransfer.setData(MIME, JSON.stringify({ userId, mode }));
            event.dataTransfer.effectAllowed = "move";
            setDragging(true);
         }}
         onDragEnd={() => setDragging(false)}
         className={`cursor-grab active:cursor-grabbing ${dragging ? "opacity-50" : ""} ${className}`}
         data-testid={`drag-person-${userId}`}
      >
         {children}
      </div>
   );
}

function useProjectDrop(projectId: number) {
   const router = useRouter();
   const [over, setOver] = useState(false);
   return {
      over,
      handlers: {
         onDragOver: (event: DragEvent) => {
            if (!event.dataTransfer.types.includes(MIME)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setOver(true);
         },
         onDragLeave: () => setOver(false),
         onDrop: (event: DragEvent) => {
            setOver(false);
            const raw = event.dataTransfer.getData(MIME);
            if (!raw) return;
            event.preventDefault();
            try {
               const { userId, mode } = JSON.parse(raw) as { userId: number; mode: DragMode };
               if (Number.isInteger(userId) && (mode === "move" || mode === "assign")) router.push(manageHref(userId, mode, projectId));
            } catch {}
         },
      },
   };
}

export function ProjectDropTh({ projectId, children }: { projectId: number; children: ReactNode }) {
   const { over, handlers } = useProjectDrop(projectId);
   return (
      <th {...handlers} data-testid={`drop-project-${projectId}`} className={`px-5 py-3 text-center transition-colors ${over ? "bg-primary-soft text-primary" : ""}`}>
         {children}
      </th>
   );
}

export function ProjectDropChip({ projectId, children }: { projectId: number; children: ReactNode }) {
   const { over, handlers } = useProjectDrop(projectId);
   return (
      <span
         {...handlers}
         data-testid={`drop-project-${projectId}`}
         className={`rounded-lg border border-dashed px-3 py-1.5 text-xs font-medium transition ${over ? "scale-105 border-primary bg-primary-soft text-primary" : "border-slate-300 text-slate-600"}`}
      >
         {children}
      </span>
   );
}

export function DropStrip({ hint, children }: { hint: string; children: ReactNode }) {
   return (
      <div className="mt-4 rounded-xl bg-slate-50 p-3" data-testid="drop-strip">
         <p className="text-xs text-slate-500">{hint}</p>
         <div className="mt-2 flex flex-wrap gap-2">{children}</div>
      </div>
   );
}
