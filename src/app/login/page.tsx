import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { safeNextPath } from "@/lib/safeNext";
import { getCurrentUser } from "@/lib/auth";
import { loginAction, setupFirstAdminAction } from "./actions";
import { LoginFeedback, LoginSubmitButton, PasswordField, TextField } from "@/components/LoginFields";
import NavIcon from "@/components/NavIcon";
import Image from "next/image";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; setup?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const currentUser = await getCurrentUser();
  if (currentUser) redirect(safeNextPath(next, "/"));
  const isFirstRun = await prisma.user.count() === 0;

  return <div className="min-h-dvh bg-slate-50 text-ink">
    <a href="#sign-in" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:text-primary">Skip to sign in</a>
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden login-brand-surface px-12 py-10 text-white lg:flex lg:flex-col xl:px-16" aria-label="About the XD Resource Portal">
        <div aria-hidden="true" className="pointer-events-none absolute -right-32 top-20 h-96 w-96 rounded-full border border-white/10" /><div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-24 h-[32rem] w-[32rem] rounded-full bg-emerald-500/10" />
        <div className="relative flex items-center gap-3"><Image src="/brand/logo-white.svg" alt="Xpert Digital" width={170} height={40} priority className="h-10 w-auto" /></div>
        <div className="relative my-auto max-w-lg py-16">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">XD Resource Portal</p>
          <h2 className="mt-5 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">Your people.<br />Your projects.<br /><span className="text-cyan-200">One clear view.</span></h2>
          <p className="mt-6 max-w-md text-base leading-7 text-cyan-100/80">Bring teams, allocations and availability together to plan work with confidence.</p>
          <ul className="mt-10 space-y-5">{[
            { icon: "team", title: "Know your teams", text: "See project ownership and reporting relationships." },
            { icon: "building", title: "Plan resources", text: "Keep assignments and shared resources visible." },
            { icon: "calendar", title: "Stay ahead of time off", text: "Plan around leave and changing availability." },
          ].map(item => <li key={item.title} className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10"><NavIcon id={item.icon} className="h-5 w-5" /></span><div><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-sm leading-6 text-cyan-100/75">{item.text}</p></div></li>)}</ul>
        </div>
        <p className="relative text-xs text-cyan-200">XD Resource Portal · Xpert Digital</p>
      </aside>
      <div className="flex min-w-0 flex-col px-5 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center justify-between gap-4"><div className="flex items-center gap-2 lg:invisible"><Image src="/brand/logo.svg" alt="Xpert Digital" width={140} height={33} priority className="brand-logo-light h-8 w-auto" /><Image src="/brand/logo-white.svg" alt="Xpert Digital" width={140} height={33} className="brand-logo-dark h-8 w-auto" /></div><span className="text-xs text-slate-500">XD Resource Portal</span></header>
        <main id="sign-in" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10 sm:py-14">
          <div className="rounded-3xl border border-slate-200 bg-surface p-6 shadow-sm sm:p-8">
            <span className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary"><NavIcon id="admin" className="h-5 w-5" /></span>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">{isFirstRun ? "Set up the XD Resource Portal" : "Welcome back"}</h1>
            <p className="mb-7 mt-3 text-sm leading-6 text-slate-600">{isFirstRun ? "Create the first Super Admin account to manage your workspace, people and access." : "Sign in to access your projects, teams and availability."}</p>
            {error && <LoginFeedback message={error} />}
            {isFirstRun ? <form action={setupFirstAdminAction} className="space-y-5" aria-label="Create Super Admin account">
              <TextField label="Full name" name="fullName" autoComplete="name" required autoFocus={!error} />
              <TextField label="Username" name="username" autoComplete="username" required hint="Use this username whenever you sign in." />
              <PasswordField label="Password" name="password" autoComplete="new-password" required minLength={8} hint="Use at least 8 characters." />
              <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" required minLength={8} />
              <LoginSubmitButton setup />
            </form> : <form action={loginAction} className="space-y-5" aria-label="Sign in to the XD Resource Portal">
              <input type="hidden" name="next" value={safeNextPath(next, "")} />
              <TextField label="Username" name="username" autoComplete="username" placeholder="Enter your username" required autoFocus={!error} invalid={!!error} />
              <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="Enter your password" required invalid={!!error} />
              <LoginSubmitButton />
            </form>}
            {!isFirstRun && <div className="mt-6 border-t border-slate-200 pt-5"><p className="text-sm font-medium text-ink">Need help signing in?</p><p className="mt-1 text-xs leading-6 text-slate-500">Contact your administrator for access or a password reset.</p></div>}
          </div>
          <p className="mt-5 px-3 text-center text-xs leading-5 text-slate-500">{isFirstRun ? "This account will have full system access." : "Use the account provided by your organisation."}</p>
        </main>
        <footer className="text-center text-xs text-slate-500">XD Resource Portal · Xpert Digital</footer>
      </div>
    </div>
  </div>;
}
