// Pure skill matching math — deliberately free of "server-only"/Prisma imports so it
// can be unit tested directly (see resourceSkillMatch.test.ts).

export type ProficiencyLevel = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";

export const PROFICIENCY_RANK: Record<ProficiencyLevel, number> = {
   BEGINNER: 1,
   INTERMEDIATE: 2,
   ADVANCED: 3,
   EXPERT: 4,
};

export const PROFICIENCY_LABEL: Record<ProficiencyLevel, string> = {
   BEGINNER: "Beginner",
   INTERMEDIATE: "Intermediate",
   ADVANCED: "Advanced",
   EXPERT: "Expert",
};

export interface SkillRequirement {
   skillId: number;
   skillName: string;
   minimumProficiency: ProficiencyLevel;
   minimumYearsExperience: number;
   requirementType: "REQUIRED" | "PREFERRED";
   weight: number;
}

export interface UserSkillEntry {
   skillId: number;
   proficiencyLevel: ProficiencyLevel;
   yearsExperience: number;
}

export interface SkillMatchResult {
   skillId: number;
   skillName: string;
   requirementType: "REQUIRED" | "PREFERRED";
   required: boolean;
   matched: boolean;
   candidateProficiency: ProficiencyLevel | null;
   requiredProficiency: ProficiencyLevel;
   proficiencyMet: boolean;
   experienceMet: boolean;
   weight: number;
}

export interface MatchSummary {
   overallMatchPercentage: number;
   skillMatchPercentage: number;
   requiredSkillsMatched: number;
   requiredSkillsTotal: number;
   requiredSkillsMissing: SkillMatchResult[];
   preferredSkillsMatched: number;
   preferredSkillsTotal: number;
   skillBreakdown: SkillMatchResult[];
   meetsAllRequired: boolean;
}

export function evaluateSkillMatch(
   candidateSkills: UserSkillEntry[],
   requirements: SkillRequirement[],
): MatchSummary {
   if (requirements.length === 0) {
      return {
         overallMatchPercentage: 100,
         skillMatchPercentage: 100,
         requiredSkillsMatched: 0,
         requiredSkillsTotal: 0,
         requiredSkillsMissing: [],
         preferredSkillsMatched: 0,
         preferredSkillsTotal: 0,
         skillBreakdown: [],
         meetsAllRequired: true,
      };
   }

   const candidateMap = new Map<number, UserSkillEntry>();
   for (const cs of candidateSkills) {
      candidateMap.set(cs.skillId, cs);
   }

   const breakdown: SkillMatchResult[] = requirements.map((req) => {
      const candidate = candidateMap.get(req.skillId);
      const candidateProficiency = candidate?.proficiencyLevel ?? null;
      const proficiencyMet = candidateProficiency !== null && PROFICIENCY_RANK[candidateProficiency] >= PROFICIENCY_RANK[req.minimumProficiency];
      const experienceMet = candidate !== undefined && candidate.yearsExperience >= req.minimumYearsExperience;
      const matched = proficiencyMet && experienceMet;

      return {
         skillId: req.skillId,
         skillName: req.skillName,
         requirementType: req.requirementType,
         required: req.requirementType === "REQUIRED",
         matched,
         candidateProficiency,
         requiredProficiency: req.minimumProficiency,
         proficiencyMet,
         experienceMet,
         weight: req.weight,
      };
   });

   const totalWeight = requirements.reduce((sum, r) => sum + r.weight, 0);
   const matchedWeight = breakdown.filter((b) => b.matched).reduce((sum, b) => sum + b.weight, 0);
   const skillMatchPercentage = totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 100;

   const requiredSkills = breakdown.filter((b) => b.required);
   const preferredSkills = breakdown.filter((b) => !b.required);
   const requiredMatched = requiredSkills.filter((b) => b.matched).length;
   const preferredMatched = preferredSkills.filter((b) => b.matched).length;
   const requiredMissing = requiredSkills.filter((b) => !b.matched);

   return {
      overallMatchPercentage: skillMatchPercentage,
      skillMatchPercentage,
      requiredSkillsMatched: requiredMatched,
      requiredSkillsTotal: requiredSkills.length,
      requiredSkillsMissing: requiredMissing,
      preferredSkillsMatched: preferredMatched,
      preferredSkillsTotal: preferredSkills.length,
      skillBreakdown: breakdown,
      meetsAllRequired: requiredMissing.length === 0,
   };
}

export interface CandidateScoreInput {
   skillMatchPercentage: number;
   availabilityPercentage: number;
   roleMatches: boolean;
   meetsAllRequiredSkills: boolean;
}

export interface CandidateScoreResult {
   overall: number;
   skill: number;
   availability: number;
   role: number;
   explanation: string[];
}

// Deterministic scoring formula:
// If role is mandatory and doesn't match → roleScore = 0 (hard filter candidate to bottom)
// Overall = (skillMatch * 0.60) + (availability * 0.30) + (roleMatch * 0.10)
export function calculateCandidateScore(input: CandidateScoreInput): CandidateScoreResult {
   const { skillMatchPercentage, availabilityPercentage, roleMatches, meetsAllRequiredSkills } = input;

   const skill = Math.round(skillMatchPercentage * 0.6);
   const availability = Math.round(availabilityPercentage * 0.3);
   const role = roleMatches ? 10 : 0;

   const overall = skill + availability + role;

   const explanation: string[] = [];
   explanation.push(`Skills: ${skillMatchPercentage}% (${skill} pts)`);
   explanation.push(`Availability: ${availabilityPercentage}% (${availability} pts)`);
   explanation.push(`Role: ${roleMatches ? "Match (10 pts)" : "No match (0 pts)"}`);
   if (!meetsAllRequiredSkills) {
      explanation.push("Missing required skills");
   }

   return { overall, skill, availability, role, explanation };
}