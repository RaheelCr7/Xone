"use client";

export default function CancelButton() {
   return (
      <button
         type="button"
         onClick={() => window.history.back()}
         className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 transition-all duration-150 ease-out hover:bg-slate-200 active:scale-95"
      >
         Cancel
      </button>
   );
}
