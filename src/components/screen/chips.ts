/** One look for every filter chip. */
export const chipClass = (active: boolean) =>
   `inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
      active ? "bg-primary-soft text-primary ring-1 ring-primary/30" : "bg-surface text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
   }`;
