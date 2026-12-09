"use client";
import { useState } from "react";
import { buttonClass } from "@/components/ui/buttonStyles";

export default function DetailsToggle({ targetId, children, initialOpen = false, primary = false }: { targetId: string; children: React.ReactNode; initialOpen?: boolean; primary?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return <button type="button" aria-controls={targetId} aria-expanded={open} className={`${buttonClass({ variant: primary ? "primary" : "secondary", size: primary ? "md" : "sm" })} ${primary ? "font-semibold shadow-sm" : ""}`} onClick={() => {
    const target = document.getElementById(targetId);
    if (target instanceof HTMLDetailsElement) { target.open = !target.open; setOpen(target.open); }
  }}>{children}</button>;
}
