import { describe, expect, it } from "vitest";
import { APP_ADMIN_CAPABILITIES, CAPABILITY_KEYS, DESK_CAPABILITIES } from "./capabilities";

describe("admin-area gate capabilities", () => {
  it("excludes every IT Service Desk capability and nothing else", () => {
    for (const desk of DESK_CAPABILITIES) expect(APP_ADMIN_CAPABILITIES).not.toContain(desk);
    expect(APP_ADMIN_CAPABILITIES.length + DESK_CAPABILITIES.length).toBe(CAPABILITY_KEYS.length);
    expect(APP_ADMIN_CAPABILITIES).toContain("canManageUsers");
    expect(APP_ADMIN_CAPABILITIES).toContain("canViewResources");
  });
  it("only lists desk capabilities that really exist", () => {
    for (const desk of DESK_CAPABILITIES) expect(CAPABILITY_KEYS).toContain(desk);
  });
});
