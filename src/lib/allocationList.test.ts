import { describe, expect, it } from "vitest";
import { barSegments, matchesQuery, projectColor, PROJECT_COLORS, sortPeople, visiblePeople, type ListPerson } from "./allocationList";

const person = (userId: number, name: string, over: Partial<ListPerson> = {}): ListPerson => ({
   userId, name, role: "Engineer", discipline: "Backend", status: "PARTIALLY_AVAILABLE", total: 50, free: 50, shared: false,
   projects: [{ id: 1, name: "BPM", percent: 50 }], leave: null, leaveRank: null, dragMode: "assign", ...over,
});

describe("barSegments", () => {
   it("uses real percentages up to 100", () => {
      expect(barSegments(person(1, "A", { total: 70, projects: [{ id: 1, name: "BPM", percent: 40 }, { id: 2, name: "CAB", percent: 30 }] })).map((s) => s.width)).toEqual([40, 30]);
   });

   it("scales down when over-allocated so the bar never overflows", () => {
      const widths = barSegments(person(1, "A", { total: 150, projects: [{ id: 1, name: "BPM", percent: 100 }, { id: 2, name: "CAB", percent: 50 }] })).map((s) => s.width);
      expect(widths).toEqual([66.7, 33.3]);
      expect(widths.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
   });

   it("is empty for someone on the bench", () => {
      expect(barSegments(person(1, "A", { total: 0, projects: [] }))).toEqual([]);
   });
});

describe("projectColor", () => {
   it("is stable per project and always from the palette", () => {
      expect(projectColor(3)).toBe(projectColor(3));
      expect(PROJECT_COLORS).toContain(projectColor(99));
   });
});

describe("matchesQuery", () => {
   const p = person(1, "Talha Hussain", { role: "Lead Engineer", projects: [{ id: 2, name: "Atlas", percent: 50 }] });
   it("matches name, role, discipline and project case-insensitively", () => {
      expect(matchesQuery(p, "talha")).toBe(true);
      expect(matchesQuery(p, "LEAD")).toBe(true);
      expect(matchesQuery(p, "backend")).toBe(true);
      expect(matchesQuery(p, "atlas")).toBe(true);
      expect(matchesQuery(p, "zzz")).toBe(false);
   });
   it("matches everyone on an empty query", () => {
      expect(matchesQuery(p, "  ")).toBe(true);
   });
});

describe("sortPeople", () => {
   const list = [
      person(1, "Bea", { total: 100, free: 0, leaveRank: 500 }),
      person(2, "Ann", { total: 0, free: 100, status: "BENCH" }),
      person(3, "Cy", { total: 60, free: 40, leaveRank: 0 }),
      person(4, "Al", { total: 60, free: 40 }),
   ];
   it("sorts by free capacity, then name", () => {
      expect(sortPeople(list, "free").map((p) => p.name)).toEqual(["Ann", "Al", "Cy", "Bea"]);
   });
   it("sorts by allocation, name and leave without mutating", () => {
      expect(sortPeople(list, "busy").map((p) => p.name)).toEqual(["Bea", "Al", "Cy", "Ann"]);
      expect(sortPeople(list, "name").map((p) => p.name)).toEqual(["Al", "Ann", "Bea", "Cy"]);
      expect(sortPeople(list, "leave").map((p) => p.name)).toEqual(["Cy", "Bea", "Al", "Ann"]);
      expect(list.map((p) => p.name)).toEqual(["Bea", "Ann", "Cy", "Al"]);
   });
   it("combines search and sort", () => {
      expect(visiblePeople(list, "ann", "name").map((p) => p.name)).toEqual(["Ann"]);
      expect(visiblePeople(list, "bpm", "name").map((p) => p.name)).toEqual(["Al", "Ann", "Bea", "Cy"]);
   });
});
