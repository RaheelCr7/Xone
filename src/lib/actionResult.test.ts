import { describe, expect, it } from "vitest";
import { failure, failureFromError, succeed } from "./actionResult";
import { DomainError } from "./errors";

describe("ActionResult helpers", () => {
  it("builds success and failure values", () => {
    expect(succeed({ id: 1 })).toEqual({ ok: true, data: { id: 1 } });
    expect(failure("Nope.")).toEqual({ ok: false, error: "Nope." });
    expect(failure("Nope.", "email")).toEqual({ ok: false, error: "Nope.", field: "email" });
  });
  it("converts domain errors and rethrows everything else", () => {
    expect(failureFromError(new DomainError("Leave already approved.", "LEAVE"))).toEqual({ ok: false, error: "Leave already approved." });
    expect(() => failureFromError(new Error("database down"))).toThrow("database down");
  });
});
