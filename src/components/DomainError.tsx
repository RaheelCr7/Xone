"use client";

export default function DomainError({ title, reset }: { title: string; reset: () => void }) {
   return <main role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-semibold">{title} is temporarily unavailable</h1>
      <p className="mt-2 text-slate-600">The rest of XOne remains available. Try this section again.</p>
      <button type="button" className="mt-4 rounded bg-slate-900 px-4 py-2 text-white" onClick={reset}>Try again</button>
   </main>;
}
