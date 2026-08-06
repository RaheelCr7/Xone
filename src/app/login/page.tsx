import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { loginAction, setupFirstAdminAction } from "./actions";
import Button from "@/components/ui/Button";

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
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-[0_2px_32px_rgba(15,23,42,0.08)]">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-sm font-bold text-white">
            K
          </span>
          <span className="text-sm font-bold text-[#16213e]">KPI Scorecard</span>
        </div>

        <h1 className="mt-6 text-2xl font-bold text-[#16213e]">
          {isFirstRun ? "Set up the Super Admin account" : "Sign in"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isFirstRun
            ? "No users exist yet. This account will be created as Super Admin, with full system access but no place in the scored org hierarchy — you'll set up roles and people next."
            : "Welcome back — enter your details to continue."}
        </p>

        {error && (
          <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
        )}

        {isFirstRun ? (
          <form action={setupFirstAdminAction} className="mt-6 space-y-4">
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
            <Button type="submit" className="w-full justify-center">
              Create Super Admin account
            </Button>
          </form>
        ) : (
          <form action={loginAction} className="mt-6 space-y-4">
            <Field label="Username" name="username" type="text" autoComplete="username" required />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required />
            <Button type="submit" className="w-full justify-center">
              Sign in
            </Button>
          </form>
        )}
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
        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm shadow-sm focus:border-sky-400 focus:outline-none"
      />
    </label>
  );
}
