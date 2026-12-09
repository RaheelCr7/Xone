import { addCalendarDays, daysBetween, formatCalendarDay, localCalendarDay, parseCalendarDay } from "@/lib/leave/leaveRules";
import type { TimelineContribution } from "@/lib/timelineContribution";

export interface PmoPeriod { from: string; to: string; span: number }
export function pmoPeriod(from?: string, to?: string, today = localCalendarDay()): PmoPeriod {
   const first = from ? parseCalendarDay(from) : today;
   const last = to ? parseCalendarDay(to) : addCalendarDays(first, 27);
   const span = daysBetween(first, last) + 1;
   if (span < 1 || span > 183) throw new Error("Choose a period between 1 and 183 calendar days.");
   return { from: formatCalendarDay(first), to: formatCalendarDay(last), span };
}

export interface PmoDay { offset: number; allocation: number; available: number | null }
export interface PmoAssignment {
   id: number; projectId: number; projectName: string; percent: number;
   start: string; end: string | null; current: boolean; lead: string | null;
   plannedDays: number; contribution: TimelineContribution | null;
}
export interface PmoPerson {
   id: number; name: string; title: string; department: string; unitId: number | null; unit: string;
   requiresProject: boolean; skills: string[]; currentPercent: number; shared: boolean;
   days: PmoDay[]; assignments: PmoAssignment[];
   timeOff: { id: number; startDate: string; endDate: string; label: string }[];
}
export interface PmoProject {
   id: number; name: string; code: string; status: string; unitId: number | null; unit: string;
   manager: string | null; leads: number; unmetDemand: number | null;
   milestones: { id: number; title: string; dueDate: string; status: string }[];
   risks: { id: number; title: string; severity: string; status: string; mitigation: string | null }[];
}
export interface PmoData {
   period: PmoPeriod; today: string; people: PmoPerson[]; projects: PmoProject[];
   units: { id: number; name: string }[]; scopeLabel: string; canEditProjects: boolean; canOpenProjects: boolean;
}

export function personCapacity(person: Pick<PmoPerson, "days">) {
   const days = person.days;
   const known = days.every((day) => day.available !== null);
   const workingDays = days.length;
   const plannedDays = days.reduce((sum, day) => sum + day.allocation / 100, 0);
   const availableDays = known ? days.reduce((sum, day) => sum + day.available!, 0) : null;
   const effectiveDays = known ? days.reduce((sum, day) => sum + day.allocation / 100 * day.available!, 0) : null;
   const freeDays = known ? days.reduce((sum, day) => sum + Math.max(0, 1 - day.allocation / 100) * day.available!, 0) : null;
   return { workingDays, plannedDays, availableDays, effectiveDays, freeDays,
      leaveDays: availableDays === null ? null : workingDays - availableDays,
      peakPercent: Math.max(0, ...days.map((day) => day.allocation)),
      overloadedDays: days.filter((day) => day.allocation > 100).length };
}

/** Simulation uses daily workload, not an average that could hide a short overlap. Never persists changes. */
export function simulateAssignment(person: Pick<PmoPerson, "days">, percent: number, startOff: number, endOff: number) {
   if (!Number.isFinite(percent) || percent <= 0 || percent > 100 || !Number.isInteger(startOff) || !Number.isInteger(endOff) || startOff >= endOff) return null;
   const selected = person.days.filter((day) => day.offset >= startOff && day.offset < endOff);
   const capacity = personCapacity({ days: selected });
   return {
      workingDays: selected.length,
      contributionDays: capacity.availableDays === null ? null : capacity.availableDays * percent / 100,
      leaveDays: capacity.leaveDays,
      peakPercent: selected.length ? Math.max(...selected.map((day) => day.allocation + percent)) : 0,
      conflictDays: selected.filter((day) => day.allocation + percent > 100).length,
      leaveConflictDays: selected.some((day) => day.available === null) ? null : selected.filter((day) => day.available! < 1).length,
   };
}

export function projectAnalytics(project: PmoProject, people: PmoPerson[], today: string) {
   const entries = people.flatMap((person) => person.assignments.filter((assignment) => assignment.projectId === project.id).map((assignment) => ({ person, assignment })));
   const assigned = new Set(entries.filter((entry) => entry.assignment.current).map((entry) => entry.person.id));
   const known = entries.every((entry) => entry.assignment.contribution !== null);
   const plannedDays = entries.reduce((sum, entry) => sum + entry.assignment.plannedDays, 0);
   const effectiveDays = known ? entries.reduce((sum, entry) => sum + entry.assignment.contribution!.contributionDays, 0) : null;
   const lostDays = effectiveDays === null ? null : Math.max(0, plannedDays - effectiveDays);
   const overdue = project.milestones.filter((item) => !["COMPLETED", "CANCELLED"].includes(item.status) && item.dueDate < today).length;
   const openRisks = project.risks.filter((risk) => risk.status === "OPEN").length;
   const warnings: string[] = [];
   if (["ACTIVE", "PLANNED"].includes(project.status) && (!project.manager || !project.leads)) warnings.push("Leadership setup incomplete");
   if (entries.some((entry) => entry.person.currentPercent > 100 && entry.assignment.current)) warnings.push("Overallocated people");
   if (lostDays !== null && lostDays > 0) warnings.push("Leave reduces contribution");
   if (project.unmetDemand !== null && project.unmetDemand > 0) warnings.push("Unfilled staffing demand");
   if (overdue) warnings.push("Overdue milestones");
   if (openRisks) warnings.push("Open risks");
   if (project.status === "ON_HOLD") warnings.push("Project on hold");
   return { currentPeople: assigned.size, periodPeople: new Set(entries.map((entry) => entry.person.id)).size,
      sharedPeople: new Set(entries.filter((entry) => entry.person.shared && entry.assignment.current).map((entry) => entry.person.id)).size,
      plannedDays, effectiveDays, lostDays, overdue, openRisks, warnings,
      retainedPercent: effectiveDays === null || plannedDays === 0 ? null : effectiveDays / plannedDays * 100 };
}
