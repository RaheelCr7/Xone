"use client";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-slate-600">Please try again. If the problem persists, contact an administrator.</p>
      {error.digest && <p className="mt-2 text-xs text-slate-400">Reference: {error.digest} (quote this when reporting the problem)</p>}
      <button type="button" className="mt-4 rounded bg-slate-900 px-4 py-2 text-white" onClick={reset}>Try again</button>
    </main>
  );
}
