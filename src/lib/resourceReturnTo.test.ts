import { describe, expect, it } from "vitest";
import { safeResourceReturnTo } from "@/lib/resourceReturnTo";

describe("safeResourceReturnTo", () => {
   const fallback = "/admin/projects/9";

   it("accepts a person's resource page", () => {
      expect(safeResourceReturnTo("/resources/42", fallback)).toBe("/resources/42");
   });

   it("accepts a person's Employee Management page", () => {
      expect(safeResourceReturnTo("/admin/users/42", fallback)).toBe("/admin/users/42");
   });

   it.each([
      ["missing", undefined],
      ["empty", ""],
      ["other internal page", "/admin/users"],
      ["nested path", "/resources/42/edit"],
      ["query string", "/resources/42?x=1"],
      ["absolute url", "https://evil.example/resources/42"],
      ["protocol-relative", "//evil.example/resources/42"],
      ["non-numeric id", "/resources/abc"],
      ["other admin page", "/admin/users/new"],
      ["nested admin path", "/admin/users/42/edit"],
   ])("falls back for %s", (_label, value) => {
      expect(safeResourceReturnTo(value, fallback)).toBe(fallback);
   });
});
