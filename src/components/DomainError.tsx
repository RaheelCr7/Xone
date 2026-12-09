"use client";

export default function DomainError({ title, reset, digest }: { title: string; reset: () => void; digest?: string }) {
   return <main role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-semibold">{title} is temporarily unavailable</h1>
      <p className="mt-2 text-slate-600">The rest of the XD Resource Portal remains available. Try this section again.</p>
      {digest && <p className="mt-2 text-xs text-slate-400">Reference: {digest} (quote this when reporting the problem)</p>}
      <button type="button" className="mt-4 rounded bg-slate-900 px-4 py-2 text-white" onClick={reset}>Try again</button>
   </main>;
}
