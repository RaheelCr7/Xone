"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/buttonStyles";
import { Chip, Tile, downloadCsv, rowKeys, slug } from "@/components/reportsShared";
import ProjectUtilisationView from "@/components/ProjectUtilisationView";
import type { ProjectUtilisation } from "@/lib/utilisationCore";
import {
  LATEST,
  PROJECT_STATUS_LABEL,
  STATE_LABEL,
  attentionItems,
  bandOf,
  projectRollup,
  scoreForPeriod,
  stateOf,
  summarizePeople,
  trendOf,
  type Band,
  type ReportPerson,
  type ReportProject,
  type ReviewState,
} from "@/lib/reportsCore";

type View = "people" | "projects" | "utilisation" | "departments" | "attention";
type Sort = "name" | "low" | "high";

const RATING_LABEL: Record<string, string> = { MET: "Met", PARTIAL: "Partial", NOT_MET: "Not met" };
const STATE_VARIANT: Record<ReviewState, "success" | "warning" | "danger" | "neutral"> = {
  APPROVED: "success",
  PENDING: "warning",
  REJECTED: "danger",
  NONE: "neutral",
};
const BAND_TEXT: Record<Band, string> = { strong: "text-emerald-600", ok: "text-sky-600", low: "text-rose-600", none: "text-slate-400" };
const BAND_FILL: Record<Band, string> = { strong: "bg-emerald-500", ok: "bg-sky-500", low: "bg-rose-500", none: "bg-slate-300" };
const CHIP_STATES: ReviewState[] = ["APPROVED", "PENDING", "REJECTED", "NONE"];

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-slate-300">&mdash;</span>;
  const w = 72;
  const h = 22;
  const min = Math.min(...values) - 3;
  const max = Math.max(...values) + 3;
  const points = values.map((v, i) => `${(i * w) / (values.length - 1)},${h - ((v - min) / (max - min)) * h}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label={up ? "Trending up" : "Trending down"} role="img">
      <polyline fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" points={points} className={up ? "stroke-emerald-500" : "stroke-rose-500"} />
    </svg>
  );
}

export default function ReportsClient({
  people,
  projects,
  utilisation,
  periods,
  threshold,
  streak,
  canExport,
}: {
  people: ReportPerson[];
  projects: ReportProject[];
  utilisation: ProjectUtilisation[];
  periods: string[];
  threshold: number;
  streak: number;
  canExport: boolean;
}) {
  const [view, setView] = useState<View>("people");
  const [period, setPeriod] = useState<string>(LATEST);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("");
  const [state, setState] = useState<ReviewState | "ALL">("ALL");
  const [lowOnly, setLowOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("name");
  const [projectStatus, setProjectStatus] = useState("ALL");
  const [personId, setPersonId] = useState<number | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const departments = useMemo(() => [...new Set(people.map((p) => p.department).filter((d): d is string => !!d))].sort(), [people]);
  const projectStatuses = useMemo(() => [...new Set(projects.map((p) => p.status))], [projects]);
  const projectsOf = useMemo(() => {
    const map = new Map<number, ReportProject[]>();
    for (const project of projects) {
      for (const team of project.teams) {
        for (const id of team.memberIds) map.set(id, [...(map.get(id) ?? []).filter((p) => p.id !== project.id), project]);
      }
    }
    return map;
  }, [projects]);

  const q = query.trim().toLowerCase();
  const matchesQuery = (p: ReportPerson) => !q || p.name.toLowerCase().includes(q) || p.username.toLowerCase().includes(q);

  const summary = useMemo(() => summarizePeople(people, period, threshold), [people, period, threshold]);

  const visiblePeople = useMemo(() => {
    const rows = people.filter((p) => {
      const score = scoreForPeriod(p, period);
      if (!matchesQuery(p)) return false;
      if (dept && p.department !== dept) return false;
      if (state !== "ALL" && stateOf(score) !== state) return false;
      if (lowOnly && !(score && score.percent < threshold)) return false;
      return true;
    });
    if (sort === "name") return rows;
    const value = (p: ReportPerson) => scoreForPeriod(p, period)?.percent ?? (sort === "low" ? Infinity : -Infinity);
    return [...rows].sort((a, b) => (sort === "low" ? value(a) - value(b) : value(b) - value(a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, period, q, dept, state, lowOnly, sort, threshold]);

  const rollups = useMemo(
    () => new Map(projects.map((p) => [p.id, projectRollup(p, peopleById, period, threshold)])),
    [projects, peopleById, period, threshold],
  );

  const visibleProjects = useMemo(
    () =>
      projects.filter((p) => {
        if (projectStatus !== "ALL" && p.status !== projectStatus) return false;
        if (!q) return true;
        if (p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)) return true;
        return p.teams.some((t) => t.memberIds.some((id) => peopleById.get(id)?.name.toLowerCase().includes(q)));
      }),
    [projects, projectStatus, q, peopleById],
  );

  const attention = useMemo(() => attentionItems(people, period, threshold, streak), [people, period, threshold, streak]);

  const departmentRows = useMemo(
    () =>
      departments.map((name) => {
        const members = people.filter((p) => p.department === name);
        const scored = members.map((p) => scoreForPeriod(p, period)).filter((s): s is NonNullable<typeof s> => !!s);
        const average = scored.length ? Math.round(scored.reduce((sum, s) => sum + s.percent, 0) / scored.length) : null;
        return { name, average, reviewed: scored.length, total: members.length };
      }),
    [departments, people, period],
  );

  const selectedPerson = personId !== null ? (peopleById.get(personId) ?? null) : null;
  const selectedProject = projectId !== null ? (projects.find((p) => p.id === projectId) ?? null) : null;

  useEffect(() => {
    if ((selectedPerson || selectedProject) && window.innerWidth < 1280) {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedPerson, selectedProject]);

  function openPerson(id: number) {
    setPersonId(id);
    setView("people");
  }
  function openProject(id: number) {
    setProjectId(id);
    setView("projects");
  }
  function pickState(next: ReviewState | "ALL") {
    setState(next);
    setLowOnly(false);
  }
  function resetFilters() {
    setQuery("");
    setDept("");
    setState("ALL");
    setLowOnly(false);
    setProjectStatus("ALL");
  }

  const periodLabel = period === LATEST ? "latest review" : period;

  function exportPeople() {
    downloadCsv(
      `scores-${slug(periodLabel)}.csv`,
      ["Name", "Username", "Role or title", "Department", "Project", "Review period", "Status", "Average %", "Scored by"],
      visiblePeople.map((p) => {
        const s = scoreForPeriod(p, period);
        return [p.name, p.username, p.subtitle, p.department ?? "", (projectsOf.get(p.id) ?? []).map((x) => x.name).join("; "), s?.period ?? "", STATE_LABEL[stateOf(s)], s ? Math.round(s.percent) : "", s?.scorer ?? ""];
      }),
    );
  }

  function projectRows(project: ReportProject): (string | number)[][] {
    const rollup = rollups.get(project.id);
    if (!rollup) return [];
    return rollup.teams.flatMap((team) =>
      team.members.map(({ person, score }) => [
        project.name,
        project.code,
        PROJECT_STATUS_LABEL[project.status] ?? project.status,
        team.name,
        person.name,
        score?.period ?? "",
        STATE_LABEL[stateOf(score)],
        score ? Math.round(score.percent) : "",
      ]),
    );
  }
  const PROJECT_HEADERS = ["Project", "Code", "Project status", "Team", "Member", "Review period", "Review status", "Average %"];

  function exportProjects() {
    downloadCsv(`project-scores-${slug(periodLabel)}.csv`, PROJECT_HEADERS, visibleProjects.flatMap(projectRows));
  }

  const showFilters = view === "people" || view === "projects";
  const emptyScope = people.length === 0;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div role="tablist" aria-label="Report view" className={`inline-flex flex-wrap rounded-full bg-slate-100 p-1 ${people.length <= 1 && projects.length === 0 && utilisation.length === 0 ? "hidden" : ""}`}>
          {(
            [
              ["people", "People"],
              ["projects", "Projects"],
              ["utilisation", "Utilisation"],
              ["departments", "Departments"],
              ["attention", `Needs attention${attention.length ? ` (${attention.length})` : ""}`],
            ] as [View, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`rounded-full px-4 py-1.5 text-sm transition-colors ${view === id ? "bg-surface font-medium text-ink shadow-sm" : "text-slate-500 hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => window.print()} className={buttonClass({ variant: "outline", size: "sm" })}>
            Print
          </button>
          {canExport && (view === "people" || view === "projects") && (
            <button type="button" onClick={view === "people" ? exportPeople : exportProjects} className={buttonClass({ size: "sm" })}>
              Export CSV ({view === "people" ? visiblePeople.length : visibleProjects.length})
            </button>
          )}
        </div>
      </div>

      {view !== "utilisation" && (
        <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {view === "projects" ? (
          <>
            <Tile label="Projects" value={projects.length} hint={`${projects.filter((p) => p.status === "ACTIVE").length} active`} />
            <Tile
              label="Average project score"
              value={(() => {
                const scored = projects.map((p) => rollups.get(p.id)?.average).filter((v): v is number => v != null);
                return scored.length ? `${Math.round(scored.reduce((a, b) => a + b, 0) / scored.length)}%` : "—";
              })()}
              hint={periodLabel}
            />
            <Tile
              label="Projects below target"
              value={projects.filter((p) => { const a = rollups.get(p.id)?.average; return a != null && a < threshold; }).length}
              hint={`under ${threshold}%`}
            />
            <Tile label="Reviews outstanding" value={projects.reduce((sum, p) => sum + (rollups.get(p.id)?.outstanding ?? 0), 0)} hint="pending or missing" />
          </>
        ) : (
          <>
            <Tile label="Average score" value={summary.average === null ? "—" : `${summary.average}%`} hint={`${summary.reviewed} of ${people.length} reviewed`} active={state === "ALL" && !lowOnly} onClick={() => { pickState("ALL"); setView("people"); }} />
            <Tile label="Awaiting approval" value={summary.awaitingApproval} hint="reviews" active={state === "PENDING"} onClick={() => { pickState(state === "PENDING" ? "ALL" : "PENDING"); setView("people"); }} />
            <Tile label="No review yet" value={summary.noReview} hint="people" active={state === "NONE"} onClick={() => { pickState(state === "NONE" ? "ALL" : "NONE"); setView("people"); }} />
            <Tile label="Below target" value={summary.belowTarget} hint={`under ${threshold}%`} active={lowOnly} onClick={() => { setState("ALL"); setLowOnly(!lowOnly); setView("people"); }} />
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
        {showFilters && (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={view === "projects" ? "Search projects or people" : "Search people"}
            aria-label="Search"
            className="min-w-[10rem] flex-1 rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm"
          />
        )}
        <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Review period" className="rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm">
          <option value={LATEST}>Latest review</option>
          {periods.map((label) => (
            <option key={label} value={label}>{label}</option>
          ))}
        </select>
        {view === "people" && (
          <>
            <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department" className="rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm">
              <option value="name">Sort: name</option>
              <option value="low">Sort: lowest score</option>
              <option value="high">Sort: highest score</option>
            </select>
          </>
        )}
      </div>
      {view === "people" && (
        <div className="mt-2 flex flex-wrap gap-1.5 print:hidden">
          <Chip on={state === "ALL" && !lowOnly} onClick={() => pickState("ALL")}>All</Chip>
          {CHIP_STATES.map((s) => (
            <Chip key={s} on={state === s} onClick={() => pickState(s)}>{STATE_LABEL[s]}</Chip>
          ))}
          {lowOnly && <Chip on onClick={() => setLowOnly(false)}>Below {threshold}% ✕</Chip>}
        </div>
      )}
      {view === "projects" && projectStatuses.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-1.5 print:hidden">
          <Chip on={projectStatus === "ALL"} onClick={() => setProjectStatus("ALL")}>All</Chip>
          {projectStatuses.map((s) => (
            <Chip key={s} on={projectStatus === s} onClick={() => setProjectStatus(s)}>{PROJECT_STATUS_LABEL[s] ?? s}</Chip>
          ))}
        </div>
      )}
        </>
      )}

      {emptyScope && view !== "projects" && view !== "utilisation" && (
        <Card className="mt-4"><p className="text-sm text-slate-500">No one is in your reporting scope yet.</p></Card>
      )}

      {view === "people" && !emptyScope && (
        <div className={`mt-4 grid gap-4 ${selectedPerson ? "xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" : ""}`}>
          <Card className="overflow-hidden !p-0 print:hidden">
            {visiblePeople.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-400">
                No one matches these filters.{" "}
                <button type="button" onClick={resetFilters} className="font-medium text-primary hover:underline">Clear filters</button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-left text-sm">
                  <thead>
                    <tr className="text-xs uppercase tracking-wide text-slate-400">
                      <th className="px-4 py-2.5 font-medium">Person</th>
                      <th className="px-3 py-2.5 font-medium">{period === LATEST ? "Latest" : "Score"}</th>
                      <th className={`px-3 py-2.5 font-medium ${selectedPerson ? "xl:hidden" : ""}`}>Trend</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className={`px-3 py-2.5 font-medium ${selectedPerson ? "xl:hidden" : ""}`}>Reviewed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePeople.map((p) => {
                      const score = scoreForPeriod(p, period);
                      const band = bandOf(score ? score.percent : null, threshold);
                      const st = stateOf(score);
                      return (
                        <tr
                          key={p.id}
                          tabIndex={0}
                          onClick={() => setPersonId(personId === p.id ? null : p.id)}
                          onKeyDown={rowKeys(() => setPersonId(personId === p.id ? null : p.id))}
                          className={`cursor-pointer border-t border-slate-100 ${personId === p.id ? "bg-primary/10" : "hover:bg-slate-50"}`}
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={p.name} size={30} imageUrl={p.imageUrl ?? undefined} />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-ink">
                                  {p.name}
                                  {p.isSelf && <span className="ml-1 text-xs font-normal text-slate-400">(you)</span>}
                                </p>
                                <p className="truncate text-xs text-slate-400">{p.subtitle}{p.department ? ` · ${p.department}` : ""}</p>
                                <div className="mt-1 flex flex-wrap gap-1" data-testid="person-projects">
                                  {(projectsOf.get(p.id) ?? []).length > 0 ? (projectsOf.get(p.id) ?? []).map((x) => <span key={x.id} className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">{x.name}</span>) : <span className="text-xs text-slate-400">No project</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className={`px-3 py-2.5 font-semibold ${BAND_TEXT[band]}`}>{score ? `${Math.round(score.percent)}%` : "—"}</td>
                          <td className={`px-3 py-2.5 ${selectedPerson ? "xl:hidden" : ""}`}><Sparkline values={trendOf(p)} /></td>
                          <td className="px-3 py-2.5"><Badge variant={STATE_VARIANT[st]}>{STATE_LABEL[st]}</Badge></td>
                          <td className={`px-3 py-2.5 text-slate-500 ${selectedPerson ? "xl:hidden" : ""}`}>{score?.submittedOn ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {selectedPerson && (
            <div ref={panelRef}>
              <PersonPanel
                person={selectedPerson}
                threshold={threshold}
                period={period}
                projects={projectsOf.get(selectedPerson.id) ?? []}
                canDownload={canExport || selectedPerson.isSelf}
                onClose={() => setPersonId(null)}
                onOpenProject={openProject}
              />
            </div>
          )}
        </div>
      )}

      {view === "projects" && (
        <div className={`mt-4 grid gap-4 ${selectedProject ? "xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : ""}`}>
          <Card className="overflow-hidden !p-0 print:hidden">
            {visibleProjects.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-400">
                {projects.length === 0 ? "No projects with people in your scope yet." : "No projects match."}
                {projects.length > 0 && (
                  <>
                    {" "}
                    <button type="button" onClick={resetFilters} className="font-medium text-primary hover:underline">Clear filters</button>
                  </>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[28rem] text-left text-sm">
                  <thead>
                    <tr className="text-xs uppercase tracking-wide text-slate-400">
                      <th className="px-4 py-2.5 font-medium">Project</th>
                      <th className="px-3 py-2.5 font-medium">Score</th>
                      <th className="px-3 py-2.5 font-medium">On target</th>
                      <th className="px-3 py-2.5 font-medium">People</th>
                      <th className="px-3 py-2.5 font-medium">Open</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleProjects.map((project) => {
                      const r = rollups.get(project.id)!;
                      const band = bandOf(r.average, threshold);
                      return (
                        <tr
                          key={project.id}
                          tabIndex={0}
                          onClick={() => setProjectId(projectId === project.id ? null : project.id)}
                          onKeyDown={rowKeys(() => setProjectId(projectId === project.id ? null : project.id))}
                          className={`cursor-pointer border-t border-slate-100 ${projectId === project.id ? "bg-primary/10" : "hover:bg-slate-50"}`}
                        >
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-ink">{project.name}</p>
                            <p className="text-xs text-slate-400">
                              {PROJECT_STATUS_LABEL[project.status] ?? project.status}
                              {project.start ? ` · ${project.start}` : ""}
                              {project.end ? ` to ${project.end}` : ""}
                            </p>
                          </td>
                          <td className={`px-3 py-2.5 font-semibold ${BAND_TEXT[band]}`}>{r.average === null ? "—" : `${r.average}%`}</td>
                          <td className="px-3 py-2.5">{r.onTargetPercent === null ? "—" : `${r.onTargetPercent}%`}</td>
                          <td className="px-3 py-2.5">
                            {r.memberCount}
                            <span className="block text-xs text-slate-400">{r.teams.length} team{r.teams.length === 1 ? "" : "s"}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            {r.outstanding > 0 ? <Badge variant="warning">{r.outstanding}</Badge> : <span className="text-slate-400">0</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {selectedProject && rollups.get(selectedProject.id) && (
            <div ref={panelRef}>
              <ProjectPanel
                project={selectedProject}
                rollup={rollups.get(selectedProject.id)!}
                threshold={threshold}
                canExport={canExport}
                onClose={() => setProjectId(null)}
                onOpenPerson={openPerson}
                onExport={() => downloadCsv(`${slug(selectedProject.name)}-scores.csv`, PROJECT_HEADERS, projectRows(selectedProject))}
              />
            </div>
          )}
        </div>
      )}

      {view === "utilisation" && <ProjectUtilisationView utilisation={utilisation} canExport={canExport} />}

      {view === "departments" && (
        <Card className="mt-4">
          {departmentRows.length === 0 ? (
            <p className="text-sm text-slate-400">No departments to show.</p>
          ) : (
            <ul className="space-y-3">
              {departmentRows.map((row) => {
                const band = bandOf(row.average, threshold);
                return (
                  <li key={row.name}>
                    <button
                      type="button"
                      onClick={() => { setDept(row.name); setView("people"); }}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                    >
                      <span className="w-32 shrink-0 truncate text-slate-600">{row.name}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <span className={`block h-full ${BAND_FILL[band]}`} style={{ width: `${row.average ?? 0}%` }} />
                      </span>
                      <span className={`w-10 text-right font-semibold ${BAND_TEXT[band]}`}>{row.average === null ? "—" : `${row.average}%`}</span>
                      <span className="hidden w-24 text-right text-xs text-slate-400 sm:block">{row.reviewed}/{row.total} reviewed</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {view === "attention" && (
        <Card className="mt-4 !p-0">
          {attention.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">Nothing needs attention for {periodLabel}.</p>
          ) : (
            <ul>
              {attention.map((item, i) => {
                const person = peopleById.get(item.personId);
                if (!person) return null;
                return (
                  <li key={`${item.personId}-${item.kind}-${i}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 first:border-t-0">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={person.name} size={30} imageUrl={person.imageUrl ?? undefined} />
                      <div>
                        <p className="text-sm font-medium text-ink">{person.name}</p>
                        <p className="text-xs text-slate-500">{item.message}</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => openPerson(item.personId)} className={buttonClass({ variant: "outline", size: "sm" })}>
                      Open
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {view !== "utilisation" && <p className="mt-4 text-xs text-slate-400 print:hidden">
        Target is {threshold}% (from the scoring policy). A project&apos;s score is the average of its team members&apos; scores for the selected period.
      </p>}
    </div>
  );
}

function PersonPanel({
  person,
  threshold,
  period,
  projects,
  canDownload,
  onClose,
  onOpenProject,
}: {
  person: ReportPerson;
  threshold: number;
  period: string;
  projects: ReportProject[];
  canDownload: boolean;
  onClose: () => void;
  onOpenProject: (id: number) => void;
}) {
  const score = scoreForPeriod(person, period);
  const band = bandOf(score ? score.percent : null, threshold);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Avatar name={person.name} size={40} imageUrl={person.imageUrl ?? undefined} />
          <div>
            <p className="text-base font-semibold text-ink">{person.name}</p>
            <p className="text-xs text-slate-500">{person.subtitle}{person.department ? ` · ${person.department}` : ""}</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className={`${buttonClass({ variant: "ghost", size: "sm" })} print:hidden`}>Close</button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Tile label={period === LATEST ? "Latest score" : period} value={score ? `${Math.round(score.percent)}%` : "—"} hint={score ? STATE_LABEL[score.status] : "no review"} />
        <div className="rounded-2xl bg-slate-50 px-3 py-2.5">
          <span className="block text-xs text-slate-500">Recent trend</span>
          <div className={`mt-2 ${BAND_TEXT[band]}`}><Sparkline values={trendOf(person)} /></div>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="mt-4 print:hidden">
          <p className="text-xs font-medium text-slate-500">Projects</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {projects.map((p) => (
              <button key={p.id} type="button" onClick={() => onOpenProject(p.id)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200">
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 space-y-2">
        {person.scores.length === 0 && <p className="text-sm text-slate-400">No reviews recorded yet.</p>}
        {person.scores.map((s, i) => (
          <details key={s.id} open={i === 0} className="rounded-xl bg-slate-50 px-3 py-2">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink">{s.period}</span>
              <span className="flex items-center gap-2">
                <Badge variant={STATE_VARIANT[s.status]}>{STATE_LABEL[s.status]}</Badge>
                <span className="text-sm font-semibold text-slate-700">{Math.round(s.percent)}%</span>
              </span>
            </summary>
            <div className="mt-2 border-t border-slate-200 pt-2">
              <p className="text-xs text-slate-500">Scored by {s.scorer} on {s.submittedOn}</p>
              {s.comment && <p className="mt-1.5 text-xs text-slate-600"><strong>Comment:</strong> {s.comment}</p>}
              <ol className="mt-2 space-y-1">
                {s.items.map((item, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-3 text-xs text-slate-600">
                    <span><span className="mr-1 text-slate-400">{idx + 1}.</span>{item.text}</span>
                    <span className="shrink-0 font-medium">{RATING_LABEL[item.rating]}</span>
                  </li>
                ))}
                {s.items.length === 0 && <li className="text-xs text-slate-400">No KPI ratings recorded.</li>}
              </ol>
            </div>
          </details>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        {canDownload && (
          <Link href={`/reports/csv/${person.id}`} className={buttonClass({ variant: "outline", size: "sm" })}>Download CSV</Link>
        )}
        <button type="button" onClick={() => window.print()} className={buttonClass({ variant: "outline", size: "sm" })}>Print</button>
      </div>
    </Card>
  );
}

function ProjectPanel({
  project,
  rollup,
  threshold,
  canExport,
  onClose,
  onOpenPerson,
  onExport,
}: {
  project: ReportProject;
  rollup: ReturnType<typeof projectRollup>;
  threshold: number;
  canExport: boolean;
  onClose: () => void;
  onOpenPerson: (id: number) => void;
  onExport: () => void;
}) {
  const total = rollup.memberCount || 1;
  const order: Band[] = ["strong", "ok", "low", "none"];
  const legend: Record<Band, string> = { strong: "Strong", ok: "On target", low: "Below target", none: "No review" };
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

      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-2xl bg-slate-50 px-3 py-2"><span className="block text-slate-500">Development Manager</span><span className="text-sm text-ink">{project.developmentManager ?? "Not set"}</span></div>
        <div className="rounded-2xl bg-slate-50 px-3 py-2"><span className="block text-slate-500">Project Manager</span><span className="text-sm text-ink">{project.projectManager ?? "Not set"}</span></div>
      </div>

      <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Score bands across the team">
        {order.map((band) => rollup.bands[band] > 0 && <span key={band} className={`block h-full ${BAND_FILL[band]}`} style={{ width: `${(100 * rollup.bands[band]) / total}%` }} />)}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        {order.map((band) => (
          <span key={band} className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-sm ${BAND_FILL[band]}`} />{legend[band]} ({rollup.bands[band]})</span>
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-400">Target {threshold}%. Average {rollup.average === null ? "not available yet" : `${rollup.average}%`}.</p>

      {project.hiddenMembers > 0 && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {project.hiddenMembers} more {project.hiddenMembers === 1 ? "person is" : "people are"} on this project but outside your scoring access, so they are not counted here.
        </p>
      )}

      {rollup.teams.map((team) => (
        <div key={team.name} className="mt-4">
          <p className="text-xs font-medium text-slate-500">{team.name}{team.lead ? ` · Team lead: ${team.lead}` : ""}</p>
          <ul className="mt-1">
            {team.members.map(({ person, score }) => {
              const band = bandOf(score ? score.percent : null, threshold);
              const st = stateOf(score);
              return (
                <li key={person.id} className="flex items-center gap-2 border-t border-slate-100 py-1.5 text-sm">
                  <button type="button" onClick={() => onOpenPerson(person.id)} className="min-w-0 flex-1 text-left hover:underline">
                    <span className="block truncate text-ink">{person.name}</span>
                    <span className="block truncate text-xs text-slate-400">{person.subtitle}</span>
                  </button>
                  <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-slate-100 sm:block"><span className={`block h-full ${BAND_FILL[band]}`} style={{ width: `${score ? score.percent : 0}%` }} /></span>
                  <span className={`w-10 text-right font-semibold ${BAND_TEXT[band]}`}>{score ? `${Math.round(score.percent)}%` : "—"}</span>
                  <Badge variant={STATE_VARIANT[st]}>{STATE_LABEL[st]}</Badge>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        {canExport && <button type="button" onClick={onExport} className={buttonClass({ variant: "outline", size: "sm" })}>Download CSV</button>}
        <button type="button" onClick={() => window.print()} className={buttonClass({ variant: "outline", size: "sm" })}>Print</button>
      </div>
    </Card>
  );
}
