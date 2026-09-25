import { describe, expect, it } from "vitest";
import { adjacentMonthKey, isoWeekLabel, isoWeekMonthKey, isoWeekOf, monthKeyLabel } from "@/lib/isoWeek";

describe("isoWeekOf", () => {
  it("formats as zero-padded YYYY-Www so string comparison sorts chronologically", () => {
    expect(isoWeekOf(new Date("2026-02-02T12:00:00Z"))).toBe("2026-W06");
  });

  it("pads single-digit weeks", () => {
    expect(isoWeekOf(new Date("2026-01-05T12:00:00Z"))).toBe("2026-W02");
  });

  it("sorts correctly as plain strings across a year boundary", () => {
    const weeks = [isoWeekOf(new Date("2026-12-28T12:00:00Z")), isoWeekOf(new Date("2027-01-04T12:00:00Z"))];
    expect([...weeks].sort()).toEqual(weeks);
  });
});

describe("isoWeekMonthKey", () => {
  it("attributes a week to the month containing its Thursday", () => {
    // ISO week 2026-W05 runs Mon Jan 26 – Sun Feb 1, 2026; its Thursday
    // (Jan 29) is in January, so the week should belong to January even
    // though it spills into February.
    expect(isoWeekMonthKey("2026-W05")).toBe("2026-01");
  });

  it("attributes a week that starts in one month but whose Thursday falls in the next", () => {
    // 2025-W44 runs Mon Oct 27 – Sun Nov 2, 2025; Thursday (Oct 30) is
    // still October.
    expect(isoWeekMonthKey("2025-W44")).toBe("2025-10");
  });
});

describe("monthKeyLabel", () => {
  it("formats a month key as a human-readable label", () => {
    expect(monthKeyLabel("2026-03")).toBe("March 2026");
  });
});

describe("isoWeekLabel", () => {
  it("formats as 'Month YYYY - Www' for user-facing text", () => {
    expect(isoWeekLabel("2026-W33")).toBe("August 2026 - W33");
  });

  it("uses the week's owning month, not just the year prefix", () => {
    // 2026-W05's Thursday falls in January, per the isoWeekMonthKey test above.
    expect(isoWeekLabel("2026-W05")).toBe("January 2026 - W05");
  });
});

describe("adjacentMonthKey", () => {
  it("moves forward a month", () => {
    expect(adjacentMonthKey("2026-03", 1)).toBe("2026-04");
  });

  it("moves backward a month", () => {
    expect(adjacentMonthKey("2026-03", -1)).toBe("2026-02");
  });

  it("rolls over a year boundary going forward", () => {
    expect(adjacentMonthKey("2026-12", 1)).toBe("2027-01");
  });

  it("rolls over a year boundary going backward", () => {
    expect(adjacentMonthKey("2026-01", -1)).toBe("2025-12");
  });
});
