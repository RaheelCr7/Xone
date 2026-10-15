import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safeNext";

describe("safeNextPath", () => {
  it("accepts relative paths, including the service desk", () => {
    expect(safeNextPath("/servicedesk")).toBe("/servicedesk");
    expect(safeNextPath("/servicedesk/tickets/5?tab=notes")).toBe("/servicedesk/tickets/5?tab=notes");
    expect(safeNextPath("/leave/approvals")).toBe("/leave/approvals");
  });
  it("falls back when empty", () => {
    expect(safeNextPath(null)).toBe("/home");
    expect(safeNextPath("")).toBe("/home");
    expect(safeNextPath(undefined, "/x")).toBe("/x");
  });
  it("blocks absolute, protocol-relative and scheme-like values", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "/javascript:alert(1)", "http:/evil"]) {
      expect(safeNextPath(bad)).toBe("/home");
    }
  });
  it("blocks control characters, huge values and a login loop", () => {
    expect(safeNextPath("/a\nb")).toBe("/home");
    expect(safeNextPath("/" + "a".repeat(600))).toBe("/home");
    expect(safeNextPath("/login?error=x")).toBe("/home");
    expect(safeNextPath("/login")).toBe("/home");
  });
});
