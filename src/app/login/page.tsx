import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { loginAction, setupFirstAdminAction } from "./actions";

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
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-sm rounded-lg border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-neutral-900">
          {isFirstRun ? "Set up the Super Admin account" : "Sign in"}
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          {isFirstRun
            ? "No users exist yet. This account will be created as Super Admin, with full system access but no place in the scored org hierarchy — you'll set up roles and people next."
            : "KPI Scorecard"}
        </p>

        {error && (
          <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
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
            <button
              type="submit"
              className="w-full rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              Create Super Admin account
            </button>
          </form>
        ) : (
          <form action={loginAction} className="mt-6 space-y-4">
            <Field label="Username" name="username" type="text" autoComplete="username" required />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required />
            <button
              type="submit"
              className="w-full rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              Sign in
            </button>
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
      <span className="text-sm font-medium text-neutral-700">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        className="mt-1 block w-full rounded-md border border-neutral-300 px-3 py-2 text-sm shadow-sm focus:border-neutral-500 focus:outline-none"
      />
    </label>
  );
}
