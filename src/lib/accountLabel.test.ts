import { describe, expect, it } from "vitest";
import { accountLabel } from "./accountLabel";

describe("accountLabel", () => {
   it("prefers the staff role", () => {
      expect(accountLabel({ role: { name: "Developer" }, isSuperAdmin: true })).toBe("Developer");
   });
   it("labels a real Super Admin", () => {
      expect(accountLabel({ role: null, isSuperAdmin: true })).toBe("Super Admin");
   });
   it("uses the admin role for a roleless admin account", () => {
      expect(accountLabel({ role: null, isSuperAdmin: false, adminRole: { name: "Human Resource" } })).toBe("Human Resource");
   });
   it("falls back to a neutral label", () => {
      expect(accountLabel({ role: null, isSuperAdmin: false, adminRole: null })).toBe("Team member");
   });
});
