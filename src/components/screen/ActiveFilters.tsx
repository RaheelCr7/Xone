/** Removable chips for the filters that are applied, with a Clear all link. No hooks: used from client components. */
export default function ActiveFilters({ filters, onRemove, onClearAll, shown, total }: { filters: { key: string; label: string }[]; onRemove: (key: string) => void; onClearAll: () => void; shown?: number; total?: number }) {
   return (
      <div className="flex min-h-7 flex-wrap items-center gap-1.5 text-xs">
         {filters.length === 0 ? (
            <span className="text-slate-400">No filters applied</span>
         ) : (
            <>
               {filters.map((filter) => (
                  <span key={filter.key} className="inline-flex items-center gap-1 rounded-full bg-primary-soft py-0.5 pl-2.5 pr-1 font-medium text-primary">
                     {filter.label}
                     <button type="button" onClick={() => onRemove(filter.key)} aria-label={`Remove filter ${filter.label}`} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-primary/15">
                        &times;
                     </button>
                  </span>
               ))}
               <button type="button" onClick={onClearAll} className="text-slate-500 underline hover:text-ink">Clear all</button>
            </>
         )}
         {shown !== undefined && total !== undefined && <span className="ml-auto text-slate-500">{shown} of {total}</span>}
      </div>
   );
}
