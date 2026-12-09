"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { buttonClass } from "@/components/ui/buttonStyles";
import { DISCIPLINES } from "@/lib/discipline";
import { generateTempPassword, suggestUsername } from "@/lib/userImport";

interface RoleOption {
  id: number;
  name: string;
  isTopOfHierarchy: boolean;
  departmentId: number | null;
}

interface ExistingUser {
  id: number;
  fullName: string;
  username: string;
  email: string | null;
  roleId: number | null;
  departmentId: number | null;
  discipline: string | null;
  reportsToId: number | null;
  jobTitle: string | null;
  isActive: boolean;
}

const input = "w-full rounded-full border border-slate-200 bg-surface px-3.5 py-2 text-sm";
const label = "mb-1 block text-xs font-medium text-slate-500";

export default function NewUserForm({
  action,
  roles,
  departments,
  users,
}: {
  action: (formData: FormData) => void;
  roles: RoleOption[];
  departments: { id: number; name: string }[];
  users: ExistingUser[];
}) {
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(() => generateTempPassword());
  const [copied, setCopied] = useState(false);
  const [roleId, setRoleId] = useState("");
  const [reportsToId, setReportsToId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [copyFrom, setCopyFrom] = useState("");

  const takenUsernames = useMemo(() => new Set(users.map((u) => u.username.toLowerCase())), [users]);
  const role = roles.find((r) => String(r.id) === roleId);
  const lockedDepartment = role?.departmentId != null ? departments.find((d) => d.id === role.departmentId) : undefined;
  const effectiveDepartmentId = lockedDepartment ? String(lockedDepartment.id) : departmentId;

  const sameName = fullName.trim() ? users.filter((u) => u.fullName.toLowerCase() === fullName.trim().toLowerCase()) : [];
  const sameEmail = email.trim() ? users.find((u) => u.email?.toLowerCase() === email.trim().toLowerCase()) : undefined;
  const usernameTaken = username.trim() !== "" && takenUsernames.has(username.trim().toLowerCase());

  function changeName(value: string) {
    setFullName(value);
    if (!usernameEdited) setUsername(value.trim() ? suggestUsername(value, takenUsernames) : "");
  }

  function applyCopy(id: string) {
    setCopyFrom(id);
    const person = users.find((u) => String(u.id) === id);
    if (!person) return;
    setRoleId(person.roleId ? String(person.roleId) : "");
    setReportsToId(person.reportsToId ? String(person.reportsToId) : "");
    setDepartmentId(person.departmentId ? String(person.departmentId) : "");
    setDiscipline(person.discipline ?? "");
    setJobTitle(person.jobTitle ?? "");
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  const managers = users.filter((u) => u.isActive && u.roleId !== null);
  const blocked = Boolean(sameEmail) || usernameTaken;

  return (
    <form action={action} className="space-y-4">
      <Card>
        <h2 className="text-sm font-semibold text-ink">Who are they?</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <label className={label} htmlFor="nu-name">Full name</label>
            <input id="nu-name" name="fullName" required value={fullName} onChange={(e) => changeName(e.target.value)} className={input} placeholder="e.g. Ayesha Khan" autoComplete="off" />
          </div>
          <div>
            <label className={label} htmlFor="nu-email">Work email (optional)</label>
            <input id="nu-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} placeholder="name@company.com" autoComplete="off" />
          </div>
        </div>

        {sameName.length > 0 && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
            Someone named {sameName[0].fullName} already exists —{" "}
            <Link href={`/admin/users/${sameName[0].id}`} className="font-medium underline">
              open their page
            </Link>{" "}
            before adding a duplicate.
          </p>
        )}
        {sameEmail && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
            That email already belongs to{" "}
            <Link href={`/admin/users/${sameEmail.id}`} className="font-medium underline">
              {sameEmail.fullName}
            </Link>
            .
          </p>
        )}

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <label className={label} htmlFor="nu-username">Username (made for you, editable)</label>
            <input
              id="nu-username"
              name="username"
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setUsernameEdited(true);
              }}
              className={input}
              autoComplete="off"
            />
            {usernameTaken && <p className="mt-1 text-xs text-rose-600">That username is taken.</p>}
          </div>
          <div>
            <label className={label} htmlFor="nu-password">Temporary password</label>
            <div className="flex items-center gap-1.5">
              <input id="nu-password" name="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={`${input} font-mono`} autoComplete="off" />
              <button type="button" onClick={() => setPassword(generateTempPassword())} className={buttonClass({ variant: "outline", size: "sm" })}>
                Regenerate
              </button>
              <button type="button" onClick={copyPassword} className={buttonClass({ variant: "outline", size: "sm" })}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">Share it with them once. They can change it after signing in.</p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Where do they sit?</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Copy settings from</span>
            <SearchableSelect
              value={copyFrom}
              onChange={applyCopy}
              placeholder="Pick a person…"
              className="w-52"
              options={users.filter((u) => u.isActive).map((u) => ({ value: String(u.id), label: u.fullName }))}
            />
          </div>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <label className={label}>Level</label>
            <input type="hidden" name="roleId" value={roleId} />
            <SearchableSelect
              value={roleId}
              onChange={(value) => {
                setRoleId(value);
                if (roles.find((r) => String(r.id) === value)?.isTopOfHierarchy) setReportsToId("");
              }}
              placeholder="Choose a level"
              options={roles.map((r) => ({ value: String(r.id), label: r.name + (r.isTopOfHierarchy ? " (no manager)" : "") }))}
            />
          </div>
          <div>
            <label className={label}>Reports to</label>
            <input type="hidden" name="reportsToId" value={role?.isTopOfHierarchy ? "" : reportsToId} />
            {role?.isTopOfHierarchy ? (
              <p className="rounded-full bg-slate-50 px-3.5 py-2 text-sm text-slate-500">Top of hierarchy — no manager</p>
            ) : (
              <SearchableSelect value={reportsToId} onChange={setReportsToId} placeholder="Choose a manager" options={managers.map((u) => ({ value: String(u.id), label: u.fullName }))} />
            )}
          </div>
          <div>
            <label className={label} htmlFor="nu-title">Job title (everyone can see this)</label>
            <input id="nu-title" name="jobTitle" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={input} placeholder="e.g. Sr Software Engineer" />
          </div>
          <div>
            <label className={label}>Department</label>
            <input type="hidden" name="departmentId" value={effectiveDepartmentId} />
            {lockedDepartment ? (
              <p className="rounded-full bg-slate-50 px-3.5 py-2 text-sm text-slate-500">{lockedDepartment.name} (from level)</p>
            ) : (
              <SearchableSelect value={departmentId} onChange={setDepartmentId} placeholder="Choose department" emptyOptionLabel="Choose department" options={departments.map((d) => ({ value: String(d.id), label: d.name }))} />
            )}
          </div>
          <div>
            <label className={label}>Discipline</label>
            <input type="hidden" name="discipline" value={discipline} />
            <SearchableSelect value={discipline} onChange={setDiscipline} placeholder="Optional" emptyOptionLabel="(none)" options={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))} />
          </div>
        </div>
      </Card>

      <div className="flex items-center justify-end gap-2">
        <Link href="/admin/users" className={buttonClass({ variant: "ghost" })}>
          Cancel
        </Link>
        <button type="submit" disabled={blocked} className={buttonClass({ size: "lg" })}>
          Add employee
        </button>
      </div>
    </form>
  );
}
