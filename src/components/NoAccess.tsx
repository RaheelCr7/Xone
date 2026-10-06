import Link from "next/link";

/** Friendly page for "you may not see this" (and "this does not exist") so nobody lands on a blank screen. */
export default function NoAccess({ title = "You don't have access to this page", message = "Your account doesn't include this area. If you think it should, ask your administrator to review your role." }: { title?: string; message?: string }) {
   return (
      <div className="mx-auto max-w-xl px-6 py-16 text-center" role="status" data-testid="no-access">
         <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-400">&#128274;</div>
         <h1 className="mt-4 text-xl font-semibold text-ink">{title}</h1>
         <p className="mt-2 text-sm text-slate-500">{message}</p>
         <Link href="/home" className="mt-5 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-medium text-on-primary shadow-sm hover:bg-primary-hover">Back to Home</Link>
      </div>
   );
}
