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
   it("keeps unrelated departments in Others", () => {
      expect(resourceGroupFor({ departmentName: "Business Unit", roleName: "Designer" })).toBe("OTHERS");
      expect(resourceGroupFor({ departmentName: null, roleName: null })).toBe("OTHERS");
   });
   it.each(["Associate QA Engineer", "QA Manager", "SQA", "Quality Assurance Engineer"])("separates %s from Project Delivery", roleName => {
      expect(resourceGroupFor({ departmentName: "Project Delivery", roleName })).toBe("QA");
   });
   it.each(["Business Analyst", "Senior Business Analyst", "BA"])("groups %s as BA", roleName => {
      expect(resourceGroupFor({ departmentName: "Project Delivery", roleName })).toBe("BA");
   });
   it.each(["Project Manager", "Project Coordinator", "Head of Projects", "Head of Program Management"])("groups %s as PMO across departments", roleName => {
      expect(resourceGroupFor({ departmentName: "Project Delivery", roleName })).toBe("PMO_PMA");
   });

});

describe("parseResourceGroup", () => {
   it("defaults to Development for missing or unknown values", () => {
      expect(parseResourceGroup(undefined)).toBe("DEVELOPMENT");
      expect(parseResourceGroup("nope")).toBe("DEVELOPMENT");
      expect(parseResourceGroup("PMO_PMA")).toBe("PMO_PMA");
   });
});
