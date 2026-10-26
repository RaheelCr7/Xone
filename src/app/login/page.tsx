import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { prisma } from "@/lib/prisma";
import { safeNextPath } from "@/lib/safeNext";
import { getCurrentUser } from "@/lib/auth";
import { loginAction, setupFirstAdminAction } from "./actions";
import Button from "@/components/ui/Button";
import { PasswordField, TextField } from "@/components/LoginFields";

const NOTES: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: "Allocation",
    text: "Who is on what, and who is free",
    icon: (
      <>
        <circle cx="7.5" cy="7" r="2.75" />
        <path d="M2.5 16c.6-2.6 2.5-4 5-4s4.4 1.4 5 4" />
        <path d="M13 4.6a2.75 2.75 0 010 5.3M14 12.2c1.9.4 3.2 1.7 3.6 3.8" />
      </>
    ),
  },
  {
    title: "KPI scoring",
    text: "Weekly scores and trends",
    icon: (
      <>
        <path d="M3 16.5h14" />
        <path d="M4.5 13l3.5-4 3 2.5 4.5-6" />
      </>
    ),
  },
  {
    title: "Approvals",
    text: "Leave and requests, signed off",
    icon: (
      <>
        <circle cx="10" cy="10" r="7" />
        <path d="M6.8 10.2l2.2 2.2 4.2-4.4" />
      </>
    ),
  },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; setup?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const currentUser = await getCurrentUser();
  if (currentUser) {
    // Already signed in (for example sent here by the IT Service Desk): continue to where they were going.
    redirect(safeNextPath(next, "/"));
  }

  const userCount = await prisma.user.count();
  const isFirstRun = userCount === 0;

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">X</span>
          <span className="text-sm font-bold text-ink">XOne</span>
        </div>
        {!isFirstRun && <span className="text-xs text-slate-500">Need access? Ask your admin</span>}
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 py-10">
        <h1 className="text-center text-3xl font-bold text-ink">{isFirstRun ? "Set up the Super Admin account" : "Sign in to XOne"}</h1>
        <p className="mt-2 max-w-sm text-center text-sm leading-relaxed text-slate-500">
          {isFirstRun
            ? "No users exist yet. This account will be created as Super Admin, with full system access but no place in the scored org hierarchy. You'll set up roles and people next."
            : "Resourcing and performance for your whole organisation."}
        </p>

        <div className="mt-7 w-full max-w-xs">
          {error && (
            <div role="alert" className="mb-4 flex items-start gap-2 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9 6a1 1 0 112 0v4a1 1 0 11-2 0V6zm1 8a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          {isFirstRun ? (
            <form action={setupFirstAdminAction} className="space-y-4">
              <TextField label="Full name" name="fullName" autoComplete="name" required autoFocus />
              <TextField label="Username" name="username" autoComplete="username" required />
              <PasswordField label="Password" name="password" autoComplete="new-password" required minLength={8} />
              <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" required minLength={8} />
              <Button type="submit" className="mt-1 w-full justify-center py-3">
                Create Super Admin account
              </Button>
            </form>
          ) : (
            <form action={loginAction} className="space-y-4">
              <input type="hidden" name="next" value={next ?? ""} />
              <TextField label="Username" name="username" autoComplete="username" placeholder="Your username" required autoFocus />
              <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="Enter your password" required />
              <Button type="submit" className="mt-1 w-full justify-center py-3">
                Sign in
              </Button>
              <p className="text-center text-xs text-slate-400">Forgot your password? Ask your admin to reset it.</p>
            </form>
          )}
        </div>
      </main>

      <footer className="grid gap-4 border-t border-slate-200 px-6 py-5 sm:grid-cols-3 sm:px-10">
        {NOTES.map((note) => (
          <div key={note.title} className="flex items-start gap-3">
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="mt-0.5 h-[18px] w-[18px] shrink-0 text-primary"
            >
              {note.icon}
            </svg>
            <div>
              <p className="text-sm font-semibold text-ink">{note.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">{note.text}</p>
            </div>
          </div>
        ))}
      </footer>
    </div>
  );
}
