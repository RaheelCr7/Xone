"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface Option {
   value: string;
   label: string;
}

export default function SearchableSelect({
   name,
   defaultValue = "",
   value: controlledValue,
   onChange,
   options,
   placeholder = "Select…",
   emptyOptionLabel,
   form,
   className = "",
}: {
   name?: string;
   defaultValue?: string;
   /** Controlled mode (live client-side filters): pass value + onChange instead of name. */
   value?: string;
   onChange?: (value: string) => void;
   options: Option[];
   placeholder?: string;
   emptyOptionLabel?: string;
   form?: string;
   className?: string;
}) {
   const allOptions = useMemo(
      () => (emptyOptionLabel ? [{ value: "", label: emptyOptionLabel }, ...options] : options),
      [options, emptyOptionLabel],
   );

   const isControlled = controlledValue !== undefined;
   const [internalValue, setInternalValue] = useState(defaultValue);
   const value = isControlled ? controlledValue : internalValue;
   const setValue = useCallback(
      (next: string) => {
         if (isControlled) onChange?.(next);
         else setInternalValue(next);
      },
      [isControlled, onChange],
   );

   const [query, setQuery] = useState(() => allOptions.find((o) => o.value === value)?.label ?? "");
   const [open, setOpen] = useState(false);
   const rootRef = useRef<HTMLDivElement>(null);

   // Derive displayed query from state — no setState-in-effect needed
   const displayedQuery = open ? query : allOptions.find((o) => o.value === value)?.label ?? "";

   useEffect(() => {
      function onClickOutside(e: MouseEvent) {
         if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
            setOpen(false);
         }
      }
      document.addEventListener("mousedown", onClickOutside);
      return () => document.removeEventListener("mousedown", onClickOutside);
   }, []);

   const selectedLabel = allOptions.find((o) => o.value === value)?.label ?? "";

   const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q || q === selectedLabel.toLowerCase()) return allOptions;
      return allOptions.filter((o) => o.label.toLowerCase().includes(q));
   }, [query, allOptions, selectedLabel]);

   return (
      <div ref={rootRef} className={`relative ${className}`}>
         {name && <input type="hidden" name={name} value={value} form={form} />}
         <input
            type="text"
            value={displayedQuery}
            placeholder={placeholder}
            onFocus={(e) => {
               setOpen(true);
               e.currentTarget.select();
            }}
            onChange={(e) => {
               setQuery(e.target.value);
               setOpen(true);
            }}
            className="w-full rounded-full border border-slate-200 px-2.5 py-1 text-xs focus:border-sky-300 focus:outline-none"
         />
         {open && (
            <div className="absolute z-20 mt-1 max-h-56 w-full min-w-[11rem] overflow-y-auto rounded-xl border border-slate-100 bg-surface py-1 shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
               {filtered.length === 0 && <p className="px-3 py-1.5 text-xs text-slate-400">No matches</p>}
               {filtered.map((o) => (
                  <button
                     key={o.value || "__empty"}
                     type="button"
                     onClick={() => {
                        setValue(o.value);
                        setQuery(o.label);
                        setOpen(false);
                     }}
                     className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-sky-50 ${
                        o.value === value ? "bg-sky-50 font-medium text-sky-700" : "text-slate-600"
                     }`}
                  >
                     {o.label}
                  </button>
               ))}
            </div>
         )}
      </div>
   );
}
