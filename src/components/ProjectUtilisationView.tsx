"use client";

import { useMemo, useRef, useEffect, useState } from "react";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/buttonStyles";
import { Chip, Tile, downloadCsv, rowKeys, slug } from "@/components/reportsShared";
import { PROJECT_STATUS_LABEL } from "@/lib/reportsCore";
import { utilisationTotals, type ProjectUtilisation, type ResourcePhase } from "@/lib/utilisationCore";

const PHASE_LABEL: Record<ResourcePhase, string> = { current: "Current", upcoming: "Upcoming", previous: "Previous" };
const PHASE_VARIANT: Record<ResourcePhase, "success" | "warning" | "neutral"> = { current: "success", upcoming: "warning", previous: "neutral" };
const HEADERS = ["Project", "Code", "Project status", "Resource", "Role or title", "Status on project", "From", "To", "Allocation %", "Working days", "Man-days"];

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function ProjectUtilisationView({ utilisation, canExport }: { utilisation: ProjectUtilisation[]; canExport: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [projectId, setProjectId] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const totals = useMemo(() => new Map(utilisation.map((p) => [p.projectId, utilisationTotals(p.resources)])), [utilisation]);
  const statuses = useMemo(() => [...new Set(utilisation.map((p) => p.status))], [utilisation]);
  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      utilisation.filter((p) => {
        if (status !== "ALL" && p.status !== status) return false;
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || p.resources.some((r) => r.name.toLowerCase().includes(q));
      }),
    [utilisation, status, q],
  );
  const selected = projectId !== null ? (utilisation.find((p) => p.projectId === projectId) ?? null) : null;

  useEffect(() => {
    if (selected && window.innerWidth < 1280) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selected]);

  const grand = utilisationTotals(visible.flatMap((p) => p.resources));
  const people = new Set(visible.flatMap((p) => p.resources.map((r) => r.userId))).size;

  function rowsOf(project: ProjectUtilisation): (string | number)[][] {
    return project.resources.map((r) => [
      project.name, project.code, PROJECT_STATUS_LABEL[project.status] ?? project.status, r.name, r.subtitle,
      PHASE_LABEL[r.phase], r.from, r.to ?? "", r.allocation, r.workingDays, r.manDays,
    ]);
  }

  if (utilisation.length === 0) {
    return <Card className="mt-4"><p className="text-sm text-slate-500">No project assignments in your scope yet.</p></Card>;
  }

  return (
    <div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Projects" value={visible.length} hint={`${visible.filter((p) => p.status === "ACTIVE").length} active`} />
        <Tile label="Resources used" value={people} hint="different people" />
        <Tile label="Man-days to date" value={fmt(grand.manDays)} hint="all shown projects" />
        <Tile label="On projects now" value={grand.current} hint={`${grand.previous} previous`} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search projects or people"
          aria-label="Search"
          className="min-w-[10rem] flex-1 rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm"
        />
        {canExport && (
          <button type="button" onClick={() => downloadCsv("project-utilisation.csv", HEADERS, visible.flatMap(rowsOf))} className={buttonClass({ size: "sm" })}>
            Export CSV ({visible.length})
          </button>
        )}
      </div>
      {statuses.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-1.5 print:hidden">
          <Chip on={status === "ALL"} onClick={() => setStatus("ALL")}>All</Chip>
          {statuses.map((s) => (
            <Chip key={s} on={status === s} onClick={() => setStatus(s)}>{PROJECT_STATUS_LABEL[s] ?? s}</Chip>
          ))}
        </div>
      )}

      <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${selected ? "xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : ""}`}>
        <Card className="overflow-hidden !p-0 print:hidden">
          {visible.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-400">
              No projects match.{" "}
              <button type="button" onClick={() => { setQuery(""); setStatus("ALL"); }} className="font-medium text-primary hover:underline">Clear filters</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-slate-400">
                    <th className="px-4 py-2.5 font-medium">Project</th>
                    <th className="px-2 py-2.5 font-medium sm:px-3">Total</th>
                    <th className="px-2 py-2.5 font-medium sm:px-3">Now</th>
                    <th className="px-2 py-2.5 font-medium sm:px-3">Prev.</th>
                    <th className="px-2 py-2.5 font-medium sm:px-3">Man-days</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((project) => {
                    const t = totals.get(project.projectId)!;
                    return (
                      <tr
                        key={project.projectId}
                        tabIndex={0}
                        onClick={() => setProjectId(projectId === project.projectId ? null : project.projectId)}
                        onKeyDown={rowKeys(() => setProjectId(projectId === project.projectId ? null : project.projectId))}
                        className={`cursor-pointer border-t border-slate-100 ${projectId === project.projectId ? "bg-primary/10" : "hover:bg-slate-50"}`}
                      >
                        <td className="px-3 py-2.5 sm:px-4">
                          <p className="font-medium text-ink">{project.name}</p>
                          <p className="text-xs text-slate-400">
                            {PROJECT_STATUS_LABEL[project.status] ?? project.status}
                            <span className="hidden sm:inline">
                              {project.start ? ` · ${project.start}` : ""}
                              {project.end ? ` to ${project.end}` : ""}
                            </span>
                          </p>
                        </td>
                        <td className="px-2 py-2.5 font-semibold text-ink sm:px-3">{t.resources}</td>
                        <td className="px-2 py-2.5 sm:px-3">
                          {t.current}
                          {t.upcoming > 0 && <span className="block text-xs text-slate-400">+{t.upcoming} upcoming</span>}
                        </td>
                        <td className="px-2 py-2.5 sm:px-3">{t.previous}</td>
                        <td className="px-2 py-2.5 font-semibold text-ink sm:px-3">{fmt(t.manDays)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {selected && (
          <div ref={panelRef}>
            <UtilisationPanel
              project={selected}
              canExport={canExport}
              onClose={() => setProjectId(null)}
              onExport={() => downloadCsv(`${slug(selected.name)}-utilisation.csv`, HEADERS, rowsOf(selected))}
            />
          </div>
        )}
      </div>

      <p className="mt-4 text-xs text-slate-400 print:hidden">
        A man-day is one working day on the project (weekends and company holidays excluded), counted at the person&apos;s allocation %, from their start date to their
        release date, or to today while they are still on it. Leave is not deducted.
      </p>
    </div>
  );
}

function UtilisationPanel({ project, canExport, onClose, onExport }: { project: ProjectUtilisation; canExport: boolean; onClose: () => void; onExport: () => void }) {
  const t = utilisationTotals(project.resources);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-ink">{project.name}</p>
          <p className="text-xs text-slate-500">
            {project.code} · {PROJECT_STATUS_LABEL[project.status] ?? project.status}
            {project.start ? ` · ${project.start}` : ""}
            {project.end ? ` to ${project.end}` : ""}
          </p>
        </div>
        <button type="button" onClick={onClose} className={`${buttonClass({ variant: "ghost", size: "sm" })} print:hidden`}>Close</button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Resources" value={t.resources} hint="in total" />
        <Tile label="Current" value={t.current} hint={t.upcoming > 0 ? `+${t.upcoming} upcoming` : "on it now"} />
        <Tile label="Previous" value={t.previous} hint="released" />
        <Tile label="Man-days" value={fmt(t.manDays)} hint="to date" />
      </div>

      {project.hiddenResources > 0 && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {project.hiddenResources} more {project.hiddenResources === 1 ? "person has" : "people have"} been on this project but are outside your resource access, so they are not counted here.
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[22rem] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-slate-400">
              <th className="py-2 pr-3 font-medium">Resource</th>
              <th className="px-3 py-2 font-medium">Period</th>
              <th className="px-3 py-2 text-right font-medium">Man-days</th>
            </tr>
          </thead>
          <tbody>
            {project.resources.map((r) => (
              <tr key={r.userId} className="border-t border-slate-100 align-top">
                <td className="py-2 pr-3">
                  <p className="font-medium text-ink">{r.name}</p>
                  <p className="text-xs text-slate-400">{r.subtitle}</p>
                </td>
                <td className="px-3 py-2">
                  <Badge variant={PHASE_VARIANT[r.phase]}>{PHASE_LABEL[r.phase]}</Badge>
                  <p className="mt-1 text-xs text-slate-500">{r.from} to {r.to ?? (r.phase === "upcoming" ? "open" : "now")}</p>
                </td>
                <td className="px-3 py-2 text-right">
                  <p className="font-semibold text-ink">{fmt(r.manDays)}</p>
                  <p className="text-xs text-slate-400">{r.workingDays} days at {r.allocation}%</p>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200">
              <td className="py-2 pr-3 text-xs font-medium text-slate-500" colSpan={2}>Total, {t.resources} {t.resources === 1 ? "resource" : "resources"}</td>
              <td className="px-3 py-2 text-right font-semibold text-ink">{fmt(t.manDays)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        {canExport && <button type="button" onClick={onExport} className={buttonClass({ variant: "outline", size: "sm" })}>Download CSV</button>}
        <button type="button" onClick={() => window.print()} className={buttonClass({ variant: "outline", size: "sm" })}>Print</button>
      </div>
    </Card>
  );
}
