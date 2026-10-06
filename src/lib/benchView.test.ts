import { describe, expect, it } from "vitest";
import { benchWaitText, daysOnBench, departmentsOf, filterBench, hasKpiWarning, parseBenchSort, sortBench, summarise, type BenchPerson } from "./benchView";

const TODAY = "2026-10-01";
const p = (id: number, name: string, over: Partial<BenchPerson> = {}): BenchPerson => ({
   id, name, group: "DEVELOPMENT", staffRole: "Engineer", department: "Project Delivery", manager: "Ali", lastProject: "BPM", benchSince: "2026-09-20", kpi: "ON_TRACK", ...over,
});

describe("daysOnBench", () => {
   it("counts whole days and never goes negative", () => {
      expect(daysOnBench("2026-09-20", TODAY)).toBe(11);
      expect(daysOnBench("2026-10-01", TODAY)).toBe(0);
      expect(daysOnBench("2026-10-05", TODAY)).toBe(0);
      expect(daysOnBench(null, TODAY)).toBeNull();
   });
   it("words the wait", () => {
      expect(benchWaitText(null)).toBe("No project yet");
      expect(benchWaitText(0)).toBe("Free today");
      expect(benchWaitText(1)).toBe("1 day on bench");
      expect(benchWaitText(19)).toBe("19 days on bench");
   });
});

describe("filterBench", () => {
   const all = [
      p(1, "Mohsin Alvi"),
      p(2, "Hira Qureshi", { group: "PMO_PMA", department: "Project Management", manager: "Sara" }),
      p(3, "Fatima Noor", { group: "OTHERS", department: "Quality", staffRole: null, lastProject: null }),
   ];
   it("keeps only the chosen tab", () => {
      expect(filterBench(all, { group: "DEVELOPMENT", department: null, query: "" }).map((x) => x.id)).toEqual([1]);
      expect(filterBench(all, { group: "OTHERS", department: null, query: "" }).map((x) => x.id)).toEqual([3]);
   });
   it("searches name, role, manager, department and last project, case-insensitively", () => {
      expect(filterBench(all, { group: "PMO_PMA", department: null, query: "sara" })).toHaveLength(1);
      expect(filterBench(all, { group: "DEVELOPMENT", department: null, query: " BPM " })).toHaveLength(1);
      expect(filterBench(all, { group: "DEVELOPMENT", department: null, query: "nobody" })).toHaveLength(0);
   });
   it("narrows by department", () => {
      expect(filterBench(all, { group: "PMO_PMA", department: "Quality", query: "" })).toHaveLength(0);
      expect(filterBench(all, { group: "PMO_PMA", department: "Project Management", query: "" })).toHaveLength(1);
   });
   it("lists distinct departments", () => {
      expect(departmentsOf([...all, p(4, "X", { department: "Quality" }), p(5, "Y", { department: null })])).toEqual(["Project Delivery", "Project Management", "Quality"]);
   });
});

describe("sortBench", () => {
   const list = [
      p(1, "Bo", { benchSince: "2026-09-28" }),
      p(2, "Ana", { benchSince: "2026-09-10", kpi: "CAUTION" }),
      p(3, "Cy", { benchSince: null }),
      p(4, "Di", { benchSince: "2026-09-20", kpi: "REVIEW_TRIGGERED" }),
   ];
   it("puts the longest wait first, never-assigned before everyone", () => {
      expect(sortBench(list, "since", TODAY).map((x) => x.id)).toEqual([3, 2, 4, 1]);
   });
   it("sorts by name", () => {
      expect(sortBench(list, "name", TODAY).map((x) => x.name)).toEqual(["Ana", "Bo", "Cy", "Di"]);
   });
   it("puts KPI warnings first, then longest wait", () => {
      expect(sortBench(list, "kpi", TODAY).map((x) => x.id)).toEqual([2, 4, 3, 1]);
   });
   it("does not mutate its input", () => {
      const copy = [...list];
      sortBench(list, "name", TODAY);
      expect(list).toEqual(copy);
   });
});

describe("summarise and helpers", () => {
   it("summarises totals, longest wait, warnings and long waits", () => {
      const s = summarise([
         p(1, "Bo", { benchSince: "2026-09-28" }),
         p(2, "Ana", { benchSince: "2026-09-10", kpi: "CAUTION" }),
         p(3, "Cy", { benchSince: null, kpi: null }),
      ], TODAY);
      expect(s).toEqual({ total: 3, longest: { name: "Ana", days: 21 }, warnings: 1, longWaits: 1 });
   });
   it("handles an empty bench", () => {
      expect(summarise([], TODAY)).toEqual({ total: 0, longest: null, warnings: 0, longWaits: 0 });
   });
   it("treats only caution and review as warnings", () => {
      expect(hasKpiWarning({ kpi: "NO_DATA" })).toBe(false);
      expect(hasKpiWarning({ kpi: null })).toBe(false);
      expect(hasKpiWarning({ kpi: "REVIEW_TRIGGERED" })).toBe(true);
   });
   it("falls back to the default sort", () => {
      expect(parseBenchSort("zzz")).toBe("since");
      expect(parseBenchSort("name")).toBe("name");
   });
});
