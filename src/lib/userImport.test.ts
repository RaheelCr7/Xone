import { describe, expect, it } from "vitest";
import { generateTempPassword, IMPORT_TEMPLATE, mapImportHeaders, parseCsv, suggestUsername, toImportRows } from "@/lib/userImport";
import { attentionFlags, needsAttention } from "@/lib/userAdminFlags";

describe("suggestUsername", () => {
  it("builds first.last and strips accents", () => {
    expect(suggestUsername("Ayesha Khan", new Set())).toBe("ayesha.khan");
    expect(suggestUsername("  José  Núñez ", new Set())).toBe("jose.nunez");
  });
  it("adds a number when taken", () => {
    expect(suggestUsername("Ayesha Khan", new Set(["ayesha.khan", "ayesha.khan2"]))).toBe("ayesha.khan3");
  });
  it("falls back for empty input", () => {
    expect(suggestUsername("!!!", new Set())).toBe("user");
  });
});

describe("generateTempPassword", () => {
  it("is deterministic with injected randomness and long enough", () => {
    const pw = generateTempPassword(() => 0);
    expect(pw).toBe("AAAAA-AAAAA9");
    expect(generateTempPassword().length).toBeGreaterThanOrEqual(8);
  });
});

describe("parseCsv", () => {
  it("handles quotes, CRLF, BOM and blank lines", () => {
    const parsed = parseCsv('﻿Name,Job title\r\n"Khan, Ayesha","Say ""hi"""\r\n\r\nSara Ali,Dev\r\n');
    expect(parsed.headers).toEqual(["Name", "Job title"]);
    expect(parsed.rows).toEqual([["Khan, Ayesha", 'Say "hi"'], ["Sara Ali", "Dev"]]);
  });
});

describe("toImportRows", () => {
  it("maps header aliases and fills missing columns with blanks", () => {
    expect(mapImportHeaders(["Full Name", "Manager", "Dept"])).toMatchObject({ reportsTo: 1 });
    const rows = toImportRows(parseCsv("name,dept,manager\nAyesha Khan,Engineering,sara.ali"));
    expect(rows).toEqual([{ fullName: "Ayesha Khan", email: "", username: "", level: "", department: "Engineering", jobTitle: "", reportsTo: "sara.ali" }]);
  });
  it("parses the bundled template", () => {
    expect(toImportRows(parseCsv(IMPORT_TEMPLATE))).toHaveLength(1);
  });
});

describe("attentionFlags", () => {
  const base = { isActive: true, isSuspended: false, isTopOfHierarchy: false, reportsToId: null, departmentId: null, currentProjectCount: 0 };
  it("flags all gaps on a live user", () => {
    const flags = attentionFlags(base);
    expect(flags).toEqual({ noReportingLine: true, noDepartment: true, notOnProject: true });
    expect(needsAttention(flags)).toBe(true);
  });
  it("does not flag top-of-hierarchy for a missing manager", () => {
    expect(attentionFlags({ ...base, isTopOfHierarchy: true }).noReportingLine).toBe(false);
  });
  it("ignores suspended and removed users", () => {
    expect(needsAttention(attentionFlags({ ...base, isSuspended: true }))).toBe(false);
    expect(needsAttention(attentionFlags({ ...base, isActive: false }))).toBe(false);
  });
});
