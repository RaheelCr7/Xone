"use client";

export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="mx-auto max-w-xl p-8"><h1 className="text-xl font-semibold">Something went wrong</h1><p className="mt-2 text-slate-600">Please try again. If the problem persists, contact an administrator.</p><button className="mt-4 rounded bg-slate-900 px-4 py-2 text-white" onClick={reset}>Try again</button></main>;
}
