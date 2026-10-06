import { describe, expect, it } from "vitest";
import { parseResourceGroup, resourceGroupFor } from "./resourceGroups";

describe("resourceGroupFor", () => {
   it("puts Project Delivery people in Development", () => {
      expect(resourceGroupFor({ departmentName: "Project Delivery", roleName: "Developer" })).toBe("DEVELOPMENT");
      expect(resourceGroupFor({ departmentName: "Project Delivery", roleName: "Team Lead" })).toBe("DEVELOPMENT");
   });
   it("puts Project Management department and PMO roles in PMO & PMA", () => {
      expect(resourceGroupFor({ departmentName: "Project Management", roleName: "Project Manager" })).toBe("PMO_PMA");
      expect(resourceGroupFor({ departmentName: "Management", roleName: "Head of PMO" })).toBe("PMO_PMA");
   });
   it("puts everyone else in Others, including people with no department", () => {
      expect(resourceGroupFor({ departmentName: "Business Unit", roleName: "SQA" })).toBe("OTHERS");
      expect(resourceGroupFor({ departmentName: null, roleName: null })).toBe("OTHERS");
   });
});

describe("parseResourceGroup", () => {
   it("defaults to Development for missing or unknown values", () => {
      expect(parseResourceGroup(undefined)).toBe("DEVELOPMENT");
      expect(parseResourceGroup("nope")).toBe("DEVELOPMENT");
      expect(parseResourceGroup("PMO_PMA")).toBe("PMO_PMA");
   });
});
