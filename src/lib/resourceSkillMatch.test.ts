import { describe, expect, it } from "vitest";
import {
   evaluateSkillMatch,
   calculateCandidateScore,
   PROFICIENCY_RANK,
   type SkillRequirement,
   type UserSkillEntry,
} from "@/lib/resourceSkillMatch";

describe("PROFICIENCY_RANK", () => {
   it("orders proficiency levels correctly", () => {
      expect(PROFICIENCY_RANK.BEGINNER).toBe(1);
      expect(PROFICIENCY_RANK.INTERMEDIATE).toBe(2);
      expect(PROFICIENCY_RANK.ADVANCED).toBe(3);
      expect(PROFICIENCY_RANK.EXPERT).toBe(4);
   });
});

describe("evaluateSkillMatch", () => {
   const requirements: SkillRequirement[] = [
      { skillId: 1, skillName: "Java", minimumProficiency: "ADVANCED", minimumYearsExperience: 3, requirementType: "REQUIRED", weight: 2 },
      { skillId: 2, skillName: "Spring Boot", minimumProficiency: "INTERMEDIATE", minimumYearsExperience: 1, requirementType: "REQUIRED", weight: 1 },
      { skillId: 3, skillName: "Azure", minimumProficiency: "INTERMEDIATE", minimumYearsExperience: 0, requirementType: "PREFERRED", weight: 1 },
   ];

   it("returns 100% when no requirements", () => {
      const result = evaluateSkillMatch([], []);
      expect(result.skillMatchPercentage).toBe(100);
      expect(result.meetsAllRequired).toBe(true);
   });

   it("exact skill match", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 1, proficiencyLevel: "ADVANCED", yearsExperience: 5 },
         { skillId: 2, proficiencyLevel: "INTERMEDIATE", yearsExperience: 2 },
         { skillId: 3, proficiencyLevel: "ADVANCED", yearsExperience: 1 },
      ];
      const result = evaluateSkillMatch(candidateSkills, requirements);
      expect(result.skillMatchPercentage).toBe(100);
      expect(result.meetsAllRequired).toBe(true);
      expect(result.requiredSkillsMatched).toBe(2);
      expect(result.preferredSkillsMatched).toBe(1);
   });

   it("higher proficiency satisfies lower requirement", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 1, proficiencyLevel: "EXPERT", yearsExperience: 5 },
         { skillId: 2, proficiencyLevel: "ADVANCED", yearsExperience: 3 },
      ];
      const result = evaluateSkillMatch(candidateSkills, requirements);
      expect(result.meetsAllRequired).toBe(true);
      expect(result.requiredSkillsMatched).toBe(2);
   });

   it("lower proficiency identified as not met", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 1, proficiencyLevel: "INTERMEDIATE", yearsExperience: 5 },
         { skillId: 2, proficiencyLevel: "INTERMEDIATE", yearsExperience: 2 },
      ];
      const result = evaluateSkillMatch(candidateSkills, requirements);
      expect(result.meetsAllRequired).toBe(false);
      expect(result.requiredSkillsMissing.length).toBe(1);
      expect(result.requiredSkillsMissing[0].skillName).toBe("Java");
   });

   it("missing required skill identified", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 2, proficiencyLevel: "INTERMEDIATE", yearsExperience: 2 },
      ];
      const result = evaluateSkillMatch(candidateSkills, requirements);
      expect(result.meetsAllRequired).toBe(false);
      expect(result.requiredSkillsMissing.length).toBe(1);
      expect(result.requiredSkillsMissing[0].skillId).toBe(1);
   });

   it("missing preferred skill does not disqualify", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 1, proficiencyLevel: "ADVANCED", yearsExperience: 5 },
         { skillId: 2, proficiencyLevel: "INTERMEDIATE", yearsExperience: 2 },
      ];
      const result = evaluateSkillMatch(candidateSkills, requirements);
      expect(result.meetsAllRequired).toBe(true);
      expect(result.preferredSkillsMatched).toBe(0);
      expect(result.preferredSkillsTotal).toBe(1);
   });

   it("years of experience match", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 1, proficiencyLevel: "ADVANCED", yearsExperience: 2 },
      ];
      const req: SkillRequirement[] = [
         { skillId: 1, skillName: "Java", minimumProficiency: "ADVANCED", minimumYearsExperience: 3, requirementType: "REQUIRED", weight: 1 },
      ];
      const result = evaluateSkillMatch(candidateSkills, req);
      expect(result.skillBreakdown[0].proficiencyMet).toBe(true);
      expect(result.skillBreakdown[0].experienceMet).toBe(false);
      expect(result.skillBreakdown[0].matched).toBe(false);
   });

   it("skill match percentage correct with partial match", () => {
      const candidateSkills: UserSkillEntry[] = [
         { skillId: 1, proficiencyLevel: "ADVANCED", yearsExperience: 5 },
      ];
      // Java (weight 2) matched, Spring Boot (weight 1) missing, Azure (weight 1) missing
      // Matched weight = 2, total weight = 4 → 50%
      const result = evaluateSkillMatch(candidateSkills, requirements);
      expect(result.skillMatchPercentage).toBe(50);
   });
});

describe("calculateCandidateScore", () => {
   it("computes score with all factors", () => {
      const score = calculateCandidateScore({
         skillMatchPercentage: 80,
         availabilityPercentage: 100,
         roleMatches: true,
         meetsAllRequiredSkills: true,
      });
      // skill: 80 * 0.6 = 48, availability: 100 * 0.3 = 30, role: 10
      expect(score.skill).toBe(48);
      expect(score.availability).toBe(30);
      expect(score.role).toBe(10);
      expect(score.overall).toBe(88);
   });

   it("role mismatch reduces score", () => {
      const score = calculateCandidateScore({
         skillMatchPercentage: 100,
         availabilityPercentage: 100,
         roleMatches: false,
         meetsAllRequiredSkills: true,
      });
      expect(score.role).toBe(0);
      expect(score.overall).toBe(90);
   });

   it("zero availability reduces score", () => {
      const score = calculateCandidateScore({
         skillMatchPercentage: 100,
         availabilityPercentage: 0,
         roleMatches: true,
         meetsAllRequiredSkills: true,
      });
      expect(score.availability).toBe(0);
      expect(score.overall).toBe(70);
   });

   it("explanation includes all factors", () => {
      const score = calculateCandidateScore({
         skillMatchPercentage: 90,
         availabilityPercentage: 50,
         roleMatches: true,
         meetsAllRequiredSkills: false,
      });
      expect(score.explanation).toHaveLength(4);
      expect(score.explanation[3]).toBe("Missing required skills");
   });
});

describe("candidate composition", () => {
   it("skill + availability evaluation", () => {
      const score = calculateCandidateScore({
         skillMatchPercentage: 92,
         availabilityPercentage: 100,
         roleMatches: true,
         meetsAllRequiredSkills: true,
      });
      // skill: 92 * 0.6 = 55.2 → 55, availability: 100 * 0.3 = 30, role: 10
      expect(score.skill).toBe(55);
      expect(score.availability).toBe(30);
      expect(score.role).toBe(10);
      expect(score.overall).toBe(95);
   });

   it("over-allocation protection remains intact", () => {
      // Even with perfect skills, 0 availability means low score
      const score = calculateCandidateScore({
         skillMatchPercentage: 100,
         availabilityPercentage: 0,
         roleMatches: true,
         meetsAllRequiredSkills: true,
      });
      expect(score.overall).toBe(70);
      expect(score.availability).toBe(0);
   });
});
