import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { loginAction, setupFirstAdminAction } from "./actions";
import Button from "@/components/ui/Button";

const FEATURES = [
  "Weekly KPI scoring across your org",
  "Multi-level approval workflows",
  "Live team dashboards & trends",
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; setup?: string }>;
}) {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    redirect("/");
  }

  const { error } = await searchParams;
  const userCount = await prisma.user.count();
  const isFirstRun = userCount === 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#eef1f7] px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl bg-white shadow-[0_20px_60px_rgba(15,23,42,0.12)] md:grid-cols-2">
        {/* Left: form */}
        <div className="p-8 sm:p-10">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-sm font-bold text-white">
              X
            </span>
            <span className="text-sm font-bold text-[#16213e]">XD Team Score Board</span>
          </div>

          <h1 className="mt-8 text-3xl font-bold text-[#16213e]">
            {isFirstRun ? "Set up the Super Admin account" : "Log in"}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {isFirstRun
              ? "No users exist yet. This account will be created as Super Admin, with full system access but no place in the scored org hierarchy — you'll set up roles and people next."
              : "Welcome back — enter your details to continue."}
          </p>

          {error && (
            <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
          )}

          {isFirstRun ? (
            <form action={setupFirstAdminAction} className="mt-8 space-y-4">
              <Field label="Full name" name="fullName" type="text" autoComplete="name" required />
              <Field label="Username" name="username" type="text" autoComplete="username" required />
              <Field
                label="Password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
              />
              <Field
                label="Confirm password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
              />
              <Button type="submit" className="w-full justify-center py-3">
                Create Super Admin account
              </Button>
            </form>
          ) : (
            <form action={loginAction} className="mt-8 space-y-4">
              <Field label="Username" name="username" type="text" autoComplete="username" required />
              <Field
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
              <p className="!mt-2 text-right text-xs text-slate-400">
                Forgot your password? Ask your admin to reset it.
              </p>
              <Button type="submit" className="w-full justify-center py-3">
                Log in
              </Button>
            </form>
          )}
        </div>

        {/* Right: brand panel */}
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#16213e] via-[#0f3d54] to-[#14b8a6] p-10 md:flex md:flex-col md:justify-between">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-28 -left-16 h-80 w-80 rounded-full bg-[#38bdf8]/25 blur-3xl" />

          <div className="relative z-10">
            <h2 className="text-3xl font-bold leading-tight text-white">
              XD Team
              <br />
              Score Board
            </h2>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/70">
              Weekly KPI scoring, approvals, and live team dashboards — all in one place for your
              organization.
            </p>
          </div>

          <div className="relative z-10 space-y-3">
            {FEATURES.map((feature) => (
              <div
                key={feature}
                className="flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 text-sm font-medium text-white backdrop-blur-sm"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-[#38bdf8]">
                  <path
                    fillRule="evenodd"
                    d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
                    clipRule="evenodd"
                  />
                </svg>
                {feature}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  name,
  type,
  autoComplete,
  required,
  minLength,
}: {
  label: string;
  name: string;
  type: string;
  autoComplete: string;
  required?: boolean;
  minLength?: number;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        className="mt-1 block w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm shadow-sm focus:border-sky-400 focus:outline-none"
      />
    </label>
  );
}
