import { describe, expect, it } from "vitest";
import { computeWeightedAverage, RATING_PERCENT } from "@/lib/scoreMath";

describe("computeWeightedAverage", () => {
  it("averages equal-weight ratings correctly", () => {
    const result = computeWeightedAverage([
      { rating: "MET", weight: 50 },
      { rating: "NOT_MET", weight: 50 },
    ]);
    expect(result).toBe(50);
  });

  it("weights unequal KPIs proportionally", () => {
    // A big 80%-weight KPI at MET should dominate a small 20%-weight NOT_MET.
    const result = computeWeightedAverage([
      { rating: "MET", weight: 80 },
      { rating: "NOT_MET", weight: 20 },
    ]);
    expect(result).toBe(80);
  });

  it("handles PARTIAL as 50%", () => {
    const result = computeWeightedAverage([{ rating: "PARTIAL", weight: 100 }]);
    expect(result).toBe(50);
  });

  it("normalizes even when weights don't sum to 100", () => {
    // 30 + 30 = 60 total, both MET — should still be 100%, not scaled down.
    const result = computeWeightedAverage([
      { rating: "MET", weight: 30 },
      { rating: "MET", weight: 30 },
    ]);
    expect(result).toBe(100);
  });

  it("falls back to an unweighted average when every weight is 0", () => {
    const result = computeWeightedAverage([
      { rating: "MET", weight: 0 },
      { rating: "NOT_MET", weight: 0 },
    ]);
    expect(result).toBe(50);
  });

  it("handles a single KPI", () => {
    const result = computeWeightedAverage([{ rating: "NOT_MET", weight: 100 }]);
    expect(result).toBe(0);
  });

  it("handles a realistic mixed set summing to exactly 100", () => {
    const result = computeWeightedAverage([
      { rating: "MET", weight: 40 },
      { rating: "PARTIAL", weight: 35 },
      { rating: "NOT_MET", weight: 25 },
    ]);
    // (100*40 + 50*35 + 0*25) / 100 = (4000 + 1750) / 100 = 57.5
    expect(result).toBeCloseTo(57.5);
  });

  it("RATING_PERCENT maps every rating to the documented percentage", () => {
    expect(RATING_PERCENT.MET).toBe(100);
    expect(RATING_PERCENT.PARTIAL).toBe(50);
    expect(RATING_PERCENT.NOT_MET).toBe(0);
  });
});
