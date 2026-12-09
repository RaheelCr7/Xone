"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { buttonClass } from "@/components/ui/buttonStyles";
import { IMPORT_TEMPLATE, type ImportResult } from "@/lib/userImport";
import type { ActionResult } from "@/lib/actionResult";

interface Option {
  value: string;
  label: string;
}

export default function ImportUsersForm({
  action,
  roles,
  departments,
  managers,
}: {
  action: (previous: ActionResult<ImportResult> | null, formData: FormData) => Promise<ActionResult<ImportResult>>;
  roles: Option[];
  departments: Option[];
  managers: Option[];
}) {
  const [outcome, formAction, pending] = useActionState(action, null);
  const result = outcome?.ok ? outcome.data : null;
  const [copied, setCopied] = useState(false);
  const [csvText, setCsvText] = useState("");

  async function copyCredentials() {
    if (!result) return;
    const csv = ["Name,Username,Temporary password", ...result.created.map((c) => `${c.fullName},${c.username},${c.password}`)].join("\n");
    try {
      await navigator.clipboard.writeText(csv);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <form action={formAction} className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-ink">1. Add your list</p>
            <p className="mt-1 text-xs text-slate-500">
              Columns: Name, Email, Level, Department, Job title, Reports to (a username or full name). Only Name is always required.{" "}
              <a
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(IMPORT_TEMPLATE)}`}
                download="xd-resource-portal-people-template.csv"
                className="font-medium text-primary hover:underline"
              >
                Download a template
              </a>
            </p>
            <input type="file" name="file" accept=".csv,text/csv" className="mt-3 block text-sm text-slate-600" />
            <p className="my-2 text-xs text-slate-400">or paste it here</p>
            <textarea
              name="csv"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={6}
              placeholder={IMPORT_TEMPLATE}
              className="w-full rounded-2xl border border-slate-200 bg-surface px-3.5 py-2 font-mono text-xs"
            />
          </div>

          <div>
            <p className="text-sm font-semibold text-ink">2. Defaults for blank cells</p>
            <div className="mt-2 grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Level</label>
                <SearchableSelect name="defaultRoleId" placeholder="None" emptyOptionLabel="(none)" options={roles} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Department</label>
                <SearchableSelect name="defaultDepartmentId" placeholder="None" emptyOptionLabel="(none)" options={departments} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Reports to</label>
                <SearchableSelect name="defaultReportsToId" placeholder="None" emptyOptionLabel="(none)" options={managers} />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Link href="/admin/users" className={buttonClass({ variant: "ghost" })}>
              Back to People
            </Link>
            <button type="submit" disabled={pending} className={buttonClass({ size: "lg" })}>
              {pending ? "Importing…" : "Import people"}
            </button>
          </div>
        </form>
      </Card>

      {outcome && !outcome.ok && (
        <Card>
          <p role="alert" className="text-sm font-semibold text-rose-700">{outcome.error}</p>
        </Card>
      )}

      {result && result.created.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-emerald-700">
              Added {result.created.length} {result.created.length === 1 ? "person" : "people"}
            </p>
            <button type="button" onClick={copyCredentials} className={buttonClass({ variant: "outline", size: "sm" })}>
              {copied ? "Copied" : "Copy usernames & passwords"}
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">These temporary passwords are shown only now. Share them and ask people to change them after signing in.</p>
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-slate-400">
                <th className="py-1 font-medium">Name</th>
                <th className="py-1 font-medium">Username</th>
                <th className="py-1 font-medium">Temporary password</th>
              </tr>
            </thead>
            <tbody>
              {result.created.map((c) => (
                <tr key={c.username} className="border-t border-slate-100">
                  <td className="py-1.5">{c.fullName}</td>
                  <td className="py-1.5 font-mono text-xs">{c.username}</td>
                  <td className="py-1.5 font-mono text-xs">{c.password}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {result && result.errors.length > 0 && (
        <Card>
          <p className="text-sm font-semibold text-rose-700">
            {result.errors.length} {result.errors.length === 1 ? "row" : "rows"} not imported
          </p>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {result.errors.map((e, i) => (
              <li key={i}>{e.row > 0 ? `Row ${e.row} — ` : ""}{e.message}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
