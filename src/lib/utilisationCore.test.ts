import { describe, expect, it } from "vitest";
import { resourceUtilisation, utilisationTotals, type UtilisationRow } from "./utilisationCore";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const row = (userId: number, start: string, end: string | null, released: boolean, allocation = 100): UtilisationRow => ({
  userId, allocation, start: d(start), end: end ? d(end) : null, released,
});
// 2026-09-28 is a Monday.
const TODAY = d("2026-10-02"); // Friday

describe("resourceUtilisation", () => {
  it("counts working days inclusively and skips weekends", () => {
    const [r] = resourceUtilisation([row(1, "2026-09-28", "2026-10-06", true)], TODAY);
    // A release date after today is capped at today: Mon 28 .. Fri 2.
    expect(r.workingDays).toBe(5);
    expect(r.phase).toBe("previous");
  });

  it("counts a released stint over a weekend", () => {
    const [r] = resourceUtilisation([row(1, "2026-09-23", "2026-09-30", true)], TODAY);
    // Wed 23, Thu 24, Fri 25, Mon 28, Tue 29, Wed 30
    expect(r.workingDays).toBe(6);
    expect(r.manDays).toBe(6);
    expect(r.lastDay?.toISOString().slice(0, 10)).toBe("2026-09-30");
  });

  it("runs a current assignment up to today, whatever its planned release says", () => {
    const [r] = resourceUtilisation([row(1, "2026-09-28", null, false)], TODAY);
    expect(r.phase).toBe("current");
    expect(r.workingDays).toBe(5);
    expect(r.lastDay).toBeNull();
  });

  it("weights by allocation", () => {
    const [r] = resourceUtilisation([row(1, "2026-09-28", null, false, 50)], TODAY);
    expect(r.workingDays).toBe(5);
    expect(r.manDays).toBe(2.5);
    expect(r.allocation).toBe(50);
  });

  it("skips holidays", () => {
    const [r] = resourceUtilisation([row(1, "2026-09-28", null, false)], TODAY, new Set(["2026-09-30"]));
    expect(r.workingDays).toBe(4);
  });

  it("does not count a person starting in the future and calls them upcoming", () => {
    const [r] = resourceUtilisation([row(1, "2026-10-12", null, false)], TODAY);
    expect(r.phase).toBe("upcoming");
    expect(r.manDays).toBe(0);
  });

  it("merges successor rows for one person without double counting an overlap", () => {
    const [r] = resourceUtilisation(
      [row(1, "2026-09-28", "2026-09-30", true), row(1, "2026-09-30", null, false)],
      TODAY,
    );
    // 28,29,30 then 30,1,2 -> 28,29,30,1,2 = 5 distinct days
    expect(r.workingDays).toBe(5);
    expect(r.phase).toBe("current");
  });

  it("takes the higher allocation on overlapping days", () => {
    const [r] = resourceUtilisation(
      [row(1, "2026-09-28", "2026-09-29", true, 50), row(1, "2026-09-29", null, false, 100)],
      TODAY,
    );
    // 28: 0.5, 29: 1, 30,1,2: 3
    expect(r.manDays).toBe(4.5);
  });

  it("orders by man-days and totals the phases", () => {
    const list = resourceUtilisation(
      [row(1, "2026-09-28", null, false), row(2, "2026-09-23", "2026-09-24", true), row(3, "2026-10-12", null, false)],
      TODAY,
    );
    expect(list.map((r) => r.userId)).toEqual([1, 2, 3]);
    expect(utilisationTotals(list)).toEqual({ resources: 3, current: 1, upcoming: 1, previous: 1, manDays: 7 });
  });
});
