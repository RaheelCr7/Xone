import { describe, expect, it } from "vitest";
import { employmentTypeLabel, formatJoiningDate, isValidGrade, joiningDateInputValue, normalizeEmployeeNo, normalizeGrade, parseEmploymentType, parseJoiningDate } from "./employeeRecord";

describe("employee record helpers", () => {
  it("parses employment types regardless of case and stray spaces", () => {
    expect(parseEmploymentType("Permanent ")).toBe("PERMANENT");
    expect(parseEmploymentType("probation")).toBe("PROBATION");
    expect(parseEmploymentType("Contract")).toBe("CONTRACT");
    expect(parseEmploymentType("Intern")).toBe("INTERN");
    expect(parseEmploymentType("Freelance")).toBeNull();
    expect(parseEmploymentType(null)).toBeNull();
    expect(parseEmploymentType("")).toBeNull();
  });

  it("labels employment types", () => {
    expect(employmentTypeLabel("PROBATION")).toBe("Probation");
    expect(employmentTypeLabel(null)).toBeNull();
  });

  it("normalizes employee numbers", () => {
    expect(normalizeEmployeeNo(" a1012 ")).toBe("A1012");
    expect(normalizeEmployeeNo("A 1012")).toBe("A1012");
    expect(normalizeEmployeeNo("   ")).toBeNull();
    expect(normalizeEmployeeNo(undefined)).toBeNull();
  });

  it("treats blank and dash as no grade", () => {
    expect(normalizeGrade("-")).toBeNull();
    expect(normalizeGrade("  ")).toBeNull();
    expect(normalizeGrade(" l5 ")).toBe("L5");
  });

  it("validates grades from L1 to L20", () => {
    expect(isValidGrade(null)).toBe(true);
    expect(isValidGrade("L1")).toBe(true);
    expect(isValidGrade("L12")).toBe(true);
    expect(isValidGrade("L20")).toBe(true);
    expect(isValidGrade("L0")).toBe(false);
    expect(isValidGrade("L21")).toBe(false);
    expect(isValidGrade("Senior")).toBe(false);
    expect(isValidGrade("5")).toBe(false);
  });

  it("parses joining dates as calendar days", () => {
    expect(parseJoiningDate("2019-02-11")?.toISOString()).toBe("2019-02-11T00:00:00.000Z");
    expect(parseJoiningDate(" 2026-09-15 ")?.toISOString()).toBe("2026-09-15T00:00:00.000Z");
    expect(parseJoiningDate("2019-02-30")).toBeNull();
    expect(parseJoiningDate("11/02/2019")).toBeNull();
    expect(parseJoiningDate("1900-01-01")).toBeNull();
    expect(parseJoiningDate("")).toBeNull();
  });

  it("formats joining dates without a time-zone shift", () => {
    expect(formatJoiningDate(new Date("2019-02-11T00:00:00.000Z"))).toBe("11 Feb 2019");
    expect(formatJoiningDate(new Date("2026-12-31T00:00:00.000Z"))).toBe("31 Dec 2026");
    expect(formatJoiningDate(null)).toBeNull();
    expect(joiningDateInputValue(new Date("2019-02-11T00:00:00.000Z"))).toBe("2019-02-11");
    expect(joiningDateInputValue(null)).toBe("");
  });
});
