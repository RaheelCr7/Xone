import Link from "next/link";
import { requireUser } from "@/lib/auth";
import NavIcon from "@/components/NavIcon";

export default async function ServiceDeskPage() {
   await requireUser();
   return (
      <main className="mx-auto flex min-h-[65vh] max-w-3xl items-center justify-center px-4 py-10 sm:px-6">
         <section className="w-full rounded-2xl border border-slate-200 bg-surface px-6 py-12 text-center shadow-sm sm:px-10">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-soft text-primary"><NavIcon id="requests" className="h-8 w-8" /></span>
            <p className="mt-6 text-sm font-semibold text-primary">IT Service Desk</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Coming soon</h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-600">Your IT support workspace is on its way. Check back here for updates.</p>
            <Link href="/home" className="mt-7 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white no-underline transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Back to home</Link>
         </section>
      </main>
   );
}
