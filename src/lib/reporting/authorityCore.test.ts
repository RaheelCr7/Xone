import { describe, expect, it } from "vitest";
import { resolveAuthorityChain, chainToHierarchy, reportingReadinessFromOutcome, type AuthorityCandidate } from "@/lib/reporting/authorityCore";

const active = (level: AuthorityCandidate["level"], type: AuthorityCandidate["type"], userId: number | null, departmentId?: number): AuthorityCandidate =>
  ({ level, type, userId, isActive: true, ...(departmentId !== undefined ? { departmentId } : {}) });
const inactive = (level: AuthorityCandidate["level"], type: AuthorityCandidate["type"], userId: number): AuthorityCandidate =>
  ({ level, type, userId, isActive: false });
const missing = (level: AuthorityCandidate["level"], type: AuthorityCandidate["type"]): AuthorityCandidate =>
  ({ level, type, userId: null, isActive: false });

describe("Development reporting fallback (section 43)", () => {
  const chain = (tl: AuthorityCandidate, dm: AuthorityCandidate) => [tl, dm, active("DEPARTMENT_HOD", "FUNCTIONAL", 900, 1)];

  it("SE -> TL (full hierarchy)", () => {
    const result = resolveAuthorityChain(chain(active("TEAM_LEAD", "PROJECT", 10), active("DEVELOPMENT_MANAGER", "PROJECT", 20)));
    expect(result).toEqual({ authorityUserId: 10, authorityType: "PROJECT", authorityLevel: "TEAM_LEAD", fallbackDepth: 0 });
  });

  it("SE -> DM when TL missing", () => {
    const result = resolveAuthorityChain(chain(missing("TEAM_LEAD", "PROJECT"), active("DEVELOPMENT_MANAGER", "PROJECT", 20)));
    expect(result).toEqual({ authorityUserId: 20, authorityType: "PROJECT", authorityLevel: "DEVELOPMENT_MANAGER", fallbackDepth: 1 });
  });

  it("SE -> DM when TL is inactive (an inactive occupant does not count as present)", () => {
    const result = resolveAuthorityChain(chain(inactive("TEAM_LEAD", "PROJECT", 10), active("DEVELOPMENT_MANAGER", "PROJECT", 20)));
    expect(result).toEqual({ authorityUserId: 20, authorityType: "PROJECT", authorityLevel: "DEVELOPMENT_MANAGER", fallbackDepth: 1 });
  });

  it("SE -> Development HOD when TL + DM both missing", () => {
    const result = resolveAuthorityChain(chain(missing("TEAM_LEAD", "PROJECT"), missing("DEVELOPMENT_MANAGER", "PROJECT")));
    expect(result).toEqual({ authorityUserId: 900, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 2, departmentId: 1 });
  });

  it("TL's own resolution -> DM (starts one rung above Team Lead)", () => {
    const result = resolveAuthorityChain([active("DEVELOPMENT_MANAGER", "PROJECT", 20), active("DEPARTMENT_HOD", "FUNCTIONAL", 900, 1)]);
    expect(result).toEqual({ authorityUserId: 20, authorityType: "PROJECT", authorityLevel: "DEVELOPMENT_MANAGER", fallbackDepth: 0 });
  });

  it("TL's own resolution -> HOD when DM missing", () => {
    const result = resolveAuthorityChain([missing("DEVELOPMENT_MANAGER", "PROJECT"), active("DEPARTMENT_HOD", "FUNCTIONAL", 900, 1)]);
    expect(result).toEqual({ authorityUserId: 900, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 1, departmentId: 1 });
  });

  it("DM's own resolution -> HOD directly (only one rung above)", () => {
    const result = resolveAuthorityChain([active("DEPARTMENT_HOD", "FUNCTIONAL", 900, 1)]);
    expect(result).toEqual({ authorityUserId: 900, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 0, departmentId: 1 });
  });

  it("no valid authority at all -> fails closed with NO_REPORTING_AUTHORITY, never a random/admin/HOD substitute", () => {
    const result = resolveAuthorityChain(chain(missing("TEAM_LEAD", "PROJECT"), missing("DEVELOPMENT_MANAGER", "PROJECT")).map((r, i) => (i === 2 ? missing("DEPARTMENT_HOD", "FUNCTIONAL") : r)));
    expect(result).toEqual({ error: "NO_REPORTING_AUTHORITY" });
  });
});

describe("PMO reporting fallback (section 44)", () => {
  const chain = (pm: AuthorityCandidate, hop: AuthorityCandidate) => [pm, hop, active("DEPARTMENT_HOD", "FUNCTIONAL", 950, 2)];

  it("PC -> PM (full hierarchy)", () => {
    const result = resolveAuthorityChain(chain(active("PROJECT_MANAGER", "PROJECT", 30), active("HOP", "PROJECT", 40)));
    expect(result).toEqual({ authorityUserId: 30, authorityType: "PROJECT", authorityLevel: "PROJECT_MANAGER", fallbackDepth: 0 });
  });

  it("PC -> HOP when PM missing", () => {
    const result = resolveAuthorityChain(chain(missing("PROJECT_MANAGER", "PROJECT"), active("HOP", "PROJECT", 40)));
    expect(result).toEqual({ authorityUserId: 40, authorityType: "PROJECT", authorityLevel: "HOP", fallbackDepth: 1 });
  });

  it("PC -> PMO Head when PM + HOP both missing", () => {
    const result = resolveAuthorityChain(chain(missing("PROJECT_MANAGER", "PROJECT"), missing("HOP", "PROJECT")));
    expect(result).toEqual({ authorityUserId: 950, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 2, departmentId: 2 });
  });

  it("PM's own resolution -> HOP", () => {
    const result = resolveAuthorityChain([active("HOP", "PROJECT", 40), active("DEPARTMENT_HOD", "FUNCTIONAL", 950, 2)]);
    expect(result).toEqual({ authorityUserId: 40, authorityType: "PROJECT", authorityLevel: "HOP", fallbackDepth: 0 });
  });

  it("PM's own resolution -> PMO Head when HOP missing", () => {
    const result = resolveAuthorityChain([missing("HOP", "PROJECT"), active("DEPARTMENT_HOD", "FUNCTIONAL", 950, 2)]);
    expect(result).toEqual({ authorityUserId: 950, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 1, departmentId: 2 });
  });

  it("HOP's own resolution -> PMO Head directly", () => {
    const result = resolveAuthorityChain([active("DEPARTMENT_HOD", "FUNCTIONAL", 950, 2)]);
    expect(result).toEqual({ authorityUserId: 950, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 0, departmentId: 2 });
  });

  it("no valid PMO authority -> fails closed", () => {
    const result = resolveAuthorityChain([missing("PROJECT_MANAGER", "PROJECT"), missing("HOP", "PROJECT"), missing("DEPARTMENT_HOD", "FUNCTIONAL")]);
    expect(result).toEqual({ error: "NO_REPORTING_AUTHORITY" });
  });
});

describe("Shared-function fallback (section 45/17)", () => {
  it("BA resolves straight to BA HOD, a single-rung purely functional chain", () => {
    const result = resolveAuthorityChain([active("DEPARTMENT_HOD", "FUNCTIONAL", 500, 5)]);
    expect(result).toEqual({ authorityUserId: 500, authorityType: "FUNCTIONAL", authorityLevel: "DEPARTMENT_HOD", fallbackDepth: 0, departmentId: 5 });
  });

  it("same person heads two different departments -- Infra and SQA each resolve correctly to that same user", () => {
    const infra = resolveAuthorityChain([active("DEPARTMENT_HOD", "FUNCTIONAL", 777, 6)]);
    const sqa = resolveAuthorityChain([active("DEPARTMENT_HOD", "FUNCTIONAL", 777, 7)]);
    expect(infra).toMatchObject({ authorityUserId: 777, departmentId: 6 });
    expect(sqa).toMatchObject({ authorityUserId: 777, departmentId: 7 });
  });

  it("a shared department with no HOD fails as NO_FUNCTIONAL_AUTHORITY, never crossing into another department's HOD", () => {
    const result = resolveAuthorityChain([missing("DEPARTMENT_HOD", "FUNCTIONAL")]);
    expect(result).toEqual({ error: "NO_FUNCTIONAL_AUTHORITY" });
  });

  it("an inactive HOD does not count as present -- fails closed, not silently promoted to another department", () => {
    const result = resolveAuthorityChain([inactive("DEPARTMENT_HOD", "FUNCTIONAL", 500)]);
    expect(result).toEqual({ error: "NO_FUNCTIONAL_AUTHORITY" });
  });
});

describe("reportingReadinessFromOutcome (section 35-36) -- reporting-chain readiness only, never F4's scoring-readiness gate", () => {
   it("READY when the nearest rung resolves with no fallback", () => {
      expect(reportingReadinessFromOutcome(resolveAuthorityChain([active("TEAM_LEAD", "PROJECT", 10)]))).toBe("READY");
   });

   it("READY_WITH_GAPS when a higher rung had to stand in but an authority was still found", () => {
      const outcome = resolveAuthorityChain([missing("TEAM_LEAD", "PROJECT"), active("DEVELOPMENT_MANAGER", "PROJECT", 20)]);
      expect(reportingReadinessFromOutcome(outcome)).toBe("READY_WITH_GAPS");
   });

   it("BLOCKED when the whole chain is exhausted", () => {
      expect(reportingReadinessFromOutcome(resolveAuthorityChain([missing("DEPARTMENT_HOD", "FUNCTIONAL")]))).toBe("BLOCKED");
   });
});

describe("chainToHierarchy", () => {
  it("lists every rung's level and current occupant, including missing ones, for the read-only hierarchy view", () => {
    const chain: AuthorityCandidate[] = [missing("TEAM_LEAD", "PROJECT"), active("DEVELOPMENT_MANAGER", "PROJECT", 20), active("DEPARTMENT_HOD", "FUNCTIONAL", 900, 1)];
    expect(chainToHierarchy(chain)).toEqual([
      { level: "TEAM_LEAD", userId: null },
      { level: "DEVELOPMENT_MANAGER", userId: 20 },
      { level: "DEPARTMENT_HOD", userId: 900 },
    ]);
  });
});
