import { expect, it } from "vitest";
import { glimpseMonths, inGlimpseMonth, glimpseWindow } from "./projectGlimpse";
const date = (text: string) => new Date(`${text}T00:00:00Z`);
const row = { startDate: date("2026-12-15"), plannedReleaseDate: null, actualReleaseDate: null, status: "PLANNED", projectEnd: date("2027-01-31") };
it("builds six consecutive calendar months across years", () => {
  expect(glimpseMonths(date("2026-12-09")).map(month => month.key)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]);
});
it("includes partial months and stops after inclusive project end", () => {
  expect(glimpseMonths(date("2026-11-01"), 4).map(month => inGlimpseMonth(row, month))).toEqual([false, true, true, false]);
});
it("respects actual releases, cancelled records and exact month boundaries", () => {
  const january = glimpseMonths(date("2027-01-01"), 1)[0];
  expect(inGlimpseMonth({ ...row, actualReleaseDate: date("2027-01-01"), status: "RELEASED" }, january)).toBe(false);
  expect(inGlimpseMonth({ ...row, status: "CANCELLED" }, january)).toBe(false);
  expect(inGlimpseMonth({ ...row, status: "RELEASED" }, january)).toBe(false);
  expect(inGlimpseMonth({ ...row, startDate: date("2027-02-01") }, january)).toBe(false);
});

it("builds a complete twelve-month planning window", () => {
  const months = glimpseMonths(date("2026-12-09"), 12);
  expect(months).toHaveLength(12);
  expect(months[0].key).toBe("2026-12");
  expect(months[11].key).toBe("2027-11");
});

it("allows independent past and future month counts including current month once", () => {
  const window = glimpseWindow(date("2026-12-09"), "3", "6");
  expect(window.months).toHaveLength(10);
  expect(window.months[0].key).toBe("2026-09");
  expect(window.months.at(-1)?.key).toBe("2027-06");
  expect(glimpseWindow(date("2026-12-09"), "0", "0").months.map(month => month.key)).toEqual(["2026-12"]);
});
it("keeps the twelve-month default and validates server-side range limits", () => {
  expect(glimpseWindow(date("2026-12-09")).months).toHaveLength(12);
  expect(glimpseWindow(date("2026-12-09"), "-1", "999")).toMatchObject({ past: 0, future: 11 });
  expect(glimpseWindow(date("2026-12-09"), "24", "24").months).toHaveLength(49);
});
