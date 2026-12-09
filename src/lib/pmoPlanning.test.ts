import { describe, expect, it } from "vitest";
import { personCapacity, pmoPeriod, projectAnalytics, simulateAssignment, type PmoPerson, type PmoProject } from "./pmoPlanning";

const person = (): PmoPerson => ({ id: 1, name: "Alex", title: "Engineer", department: "Delivery", unitId: 1, unit: "Delivery", requiresProject: true, skills: [], currentPercent: 100, shared: true, assignments: [], timeOff: [], days: [{ offset: 0, allocation: 50, available: 1 }, { offset: 1, allocation: 150, available: 0.5 }, { offset: 2, allocation: 0, available: 0 }] });
const project = (): PmoProject => ({ id: 1, name: "Project", code: "P1", unitId: 1, unit: "Delivery", status: "ACTIVE", manager: "Manager", leads: 1, unmetDemand: 2, milestones: [], risks: [] });

describe("PMO planning", () => {
   it("validates dates, ordering and bounded reporting periods", () => {
      expect(pmoPeriod("2026-12-07", "2026-12-08")).toEqual({ from: "2026-12-07", to: "2026-12-08", span: 2 });
      expect(() => pmoPeriod("2026-02-30", "2026-03-01")).toThrow();
      expect(() => pmoPeriod("2026-12-08", "2026-12-07")).toThrow();
      expect(() => pmoPeriod("2026-01-01", "2026-12-31")).toThrow();
   });
   it("computes leave-adjusted capacity and highlights peak rather than average overload", () => {
      expect(personCapacity(person())).toMatchObject({ workingDays: 3, plannedDays: 2, availableDays: 1.5, leaveDays: 1.5, effectiveDays: 1.25, freeDays: 0.5, peakPercent: 150, overloadedDays: 1 });
   });
   it("never turns hidden availability into a healthy zero", () => {
      const p = person(); p.days[0].available = null;
      expect(personCapacity(p)).toMatchObject({ availableDays: null, leaveDays: null, freeDays: null, effectiveDays: null, plannedDays: 2 });
   });
   it("what-if scenarios check every working day, preserve half-day leave, and do not mutate the schedule", () => {
      const p = person(); const original = JSON.stringify(p);
      expect(simulateAssignment(p, 50, 0, 2)).toEqual({ workingDays: 2, contributionDays: 0.75, leaveDays: 0.5, peakPercent: 200, conflictDays: 1, leaveConflictDays: 1 });
      expect(JSON.stringify(p)).toBe(original);
      expect(simulateAssignment(p, 101, 0, 3)).toBeNull();
      expect(simulateAssignment(p, 25, 3, 2)).toBeNull();
   });
   it("deduplicates project headcounts and reports milestones, risk and lost contribution", () => {
      const p = person();
      const contribution = { workingDays: 10, leaveDays: 2, availableDays: 8, plannedDays: 5, contributionDays: 4, leavePercent: 20, availablePercent: 80, contributionPercent: 40 };
      p.assignments = [1, 2].map((id) => ({ id, projectId: 1, projectName: "Project", percent: 50, start: "2026-12-01", end: null, current: true, lead: "Lead", plannedDays: 5, contribution }));
      const proj = project(); proj.milestones = [{ id: 1, title: "Release", dueDate: "2026-12-01", status: "PLANNED" }, { id: 2, title: "Done", dueDate: "2026-12-01", status: "COMPLETED" }];
      proj.risks = [{ id: 1, title: "Dependency", severity: "HIGH", status: "OPEN", mitigation: null }];
      const result = projectAnalytics(proj, [p], "2026-12-07");
      expect(result).toMatchObject({ currentPeople: 1, periodPeople: 1, sharedPeople: 1, plannedDays: 10, effectiveDays: 8, lostDays: 2, retainedPercent: 80, overdue: 1, openRisks: 1 });
      expect(result.warnings).toContain("Unfilled staffing demand");
   });
   it("has no fabricated contribution when any project member's leave is hidden", () => {
      const p = person(); p.assignments = [{ id: 1, projectId: 1, projectName: "Project", percent: 100, start: "2026-12-01", end: null, current: true, lead: null, plannedDays: 10, contribution: null }];
      expect(projectAnalytics(project(), [p], "2026-12-07")).toMatchObject({ plannedDays: 10, effectiveDays: null, lostDays: null, retainedPercent: null });
   });
});
