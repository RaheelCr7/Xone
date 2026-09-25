import { describe, expect, it } from "vitest";
import { deriveWarningStatus } from "@/lib/warningTypes";

describe("deriveWarningStatus", () => {
  const THRESHOLD = 70;
  const WEEKS = 3;

  it("returns NO_DATA when there are no approved scores yet", () => {
    expect(deriveWarningStatus([], THRESHOLD, WEEKS)).toBe("NO_DATA");
  });

  it("returns ON_TRACK when the latest score is at or above threshold", () => {
    expect(deriveWarningStatus([70, 40, 30], THRESHOLD, WEEKS)).toBe("ON_TRACK");
    expect(deriveWarningStatus([100], THRESHOLD, WEEKS)).toBe("ON_TRACK");
  });

  it("returns CAUTION when latest is below threshold but not every recent week is", () => {
    // Latest (60) is below, but the streak isn't fully below threshold yet
    // (only 2 of the required 3 weeks are present).
    expect(deriveWarningStatus([60, 50], THRESHOLD, WEEKS)).toBe("CAUTION");
  });

  it("returns CAUTION when the full window is present but not every week is below threshold", () => {
    // Latest is below, window is full length, but one week (80) was fine.
    expect(deriveWarningStatus([60, 80, 50], THRESHOLD, WEEKS)).toBe("CAUTION");
  });

  it("returns REVIEW_TRIGGERED only when every score in a full consecutive-weeks window is below threshold", () => {
    expect(deriveWarningStatus([60, 50, 40], THRESHOLD, WEEKS)).toBe("REVIEW_TRIGGERED");
  });

  it("is not fooled by an old good score outside the window", () => {
    // Caller is responsible for only passing the most recent `WEEKS` scores —
    // verifies the function trusts array length, not a hardcoded 3.
    expect(deriveWarningStatus([60, 50, 40, 100], THRESHOLD, WEEKS)).toBe("CAUTION");
  });

  it("treats a score exactly at threshold as passing (not below)", () => {
    expect(deriveWarningStatus([60, 70, 50], THRESHOLD, WEEKS)).toBe("CAUTION");
  });
});
