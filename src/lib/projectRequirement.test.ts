import { describe, expect, it } from "vitest";
import { requiresProject } from "./projectRequirement";

describe("requiresProject", () => {
  it("uses department type independently of its name or legacy unit", () => {
    expect(requiresProject("Engineering", "DEVELOPMENT")).toBe(true);
    expect(requiresProject("Operations", "SHARED_FUNCTION")).toBe(false);
    expect(requiresProject("Delivery governance", "PMO")).toBe(false);
    expect(requiresProject("New department")).toBe(true);
  });
  it("expects people in Project Delivery to be on a project", () => {
    expect(requiresProject("Project Delivery")).toBe(true);
  });

  it("does not expect people in other units to be on a project", () => {
    for (const unit of ["Shared Services", "Sales", "Managed Services", "Management"]) {
      expect(requiresProject(unit)).toBe(false);
    }
  });

  it("keeps the old behaviour when the unit is unknown", () => {
    expect(requiresProject(null)).toBe(true);
    expect(requiresProject(undefined)).toBe(true);
    expect(requiresProject("")).toBe(true);
  });
});
