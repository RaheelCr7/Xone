import { describe, expect, it } from "vitest";
import { addDays, DAY_MS, daysBetween, localDayStart, utcDayStart } from "./dates";

describe("dates", () => {
  it("utcDayStart ignores the local timezone", () => {
    const late = new Date("2026-03-10T23:59:59.000Z");
    expect(utcDayStart(late).toISOString()).toBe("2026-03-10T00:00:00.000Z");
  });
  it("localDayStart returns local midnight without mutating its input", () => {
    const input = new Date(2026, 2, 10, 15, 30);
    const start = localDayStart(input);
    expect([start.getFullYear(), start.getMonth(), start.getDate(), start.getHours(), start.getMinutes()]).toEqual([2026, 2, 10, 0, 0]);
    expect(input.getHours()).toBe(15);
  });
  it("addDays and daysBetween agree", () => {
    const from = new Date("2026-01-01T12:00:00.000Z");
    expect(addDays(from, 3).getTime() - from.getTime()).toBe(3 * DAY_MS);
    expect(daysBetween(from, addDays(from, 3))).toBe(3);
    expect(daysBetween(from, addDays(from, -1))).toBe(-1);
  });
});
