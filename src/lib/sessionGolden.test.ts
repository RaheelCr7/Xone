import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectors from "./__fixtures__/session-golden-vectors.json";
import { verifySessionToken } from "./session";

// The SAME vectors must pass in the IT Service Desk repo (tests/session-golden-vectors.json). If either side changes
// the token format, one of the two suites fails.
describe("session token golden vectors (shared with the IT Service Desk)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(vectors.now);
    vi.stubEnv("SESSION_SECRET", vectors.secret);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  for (const testCase of vectors.cases) {
    it(testCase.name, async () => {
      expect(await verifySessionToken(testCase.token)).toEqual(testCase.expect);
    });
  }
});
