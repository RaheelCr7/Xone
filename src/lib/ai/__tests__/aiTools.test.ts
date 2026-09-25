import { describe, expect, it } from "vitest";
import { evaluateSkillMatch } from "@/lib/resourceSkillMatch";

// Reuse existing skill matching tests for AI tool layer
describe("AI tool layer integration", () => {
   it("evaluateSkillMatch available for AI tools", () => {
      const result = evaluateSkillMatch(
         [{ skillId: 1, proficiencyLevel: "EXPERT", yearsExperience: 5 }],
         [{ skillId: 1, skillName: "Java", minimumProficiency: "ADVANCED", minimumYearsExperience: 3, requirementType: "REQUIRED", weight: 1 }],
      );
      expect(result.skillMatchPercentage).toBe(100);
      expect(result.meetsAllRequired).toBe(true);
   });

   it("missing required skill flagged for AI explanation", () => {
      const result = evaluateSkillMatch([], [
         { skillId: 1, skillName: "Java", minimumProficiency: "ADVANCED", minimumYearsExperience: 3, requirementType: "REQUIRED", weight: 1 },
      ]);
      expect(result.meetsAllRequired).toBe(false);
      expect(result.requiredSkillsMissing.length).toBe(1);
      expect(result.requiredSkillsMissing[0].skillName).toBe("Java");
   });

   it("preferred skill missing does not disqualify", () => {
      const result = evaluateSkillMatch([], [
         { skillId: 1, skillName: "Azure", minimumProficiency: "INTERMEDIATE", minimumYearsExperience: 0, requirementType: "PREFERRED", weight: 1 },
      ]);
      expect(result.meetsAllRequired).toBe(true);
      expect(result.preferredSkillsMatched).toBe(0);
   });
});

describe("AI data integrity", () => {
   it("higher proficiency satisfies lower requirement", () => {
      const result = evaluateSkillMatch(
         [{ skillId: 1, proficiencyLevel: "EXPERT", yearsExperience: 10 }],
         [{ skillId: 1, skillName: "Java", minimumProficiency: "INTERMEDIATE", minimumYearsExperience: 2, requirementType: "REQUIRED", weight: 1 }],
      );
      expect(result.skillBreakdown[0].proficiencyMet).toBe(true);
      expect(result.skillBreakdown[0].experienceMet).toBe(true);
   });

   it("lower proficiency fails requirement", () => {
      const result = evaluateSkillMatch(
         [{ skillId: 1, proficiencyLevel: "BEGINNER", yearsExperience: 1 }],
         [{ skillId: 1, skillName: "Java", minimumProficiency: "ADVANCED", minimumYearsExperience: 5, requirementType: "REQUIRED", weight: 1 }],
      );
      expect(result.skillBreakdown[0].proficiencyMet).toBe(false);
      expect(result.skillBreakdown[0].experienceMet).toBe(false);
      expect(result.skillBreakdown[0].matched).toBe(false);
   });
});
