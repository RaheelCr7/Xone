import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Performance Historical Integrity", () => {
   it("ScoreItem snapshots KPI text and weight at scoring time", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      // ScoreItem should have kpiText and weight fields for historical snapshot
      expect(schema).toContain("model ScoreItem");
      expect(schema).toContain("kpiText");
      expect(schema).toContain("weight");
   });

   it("WeeklyScore tracks template version", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("templateVersion");
   });

   it("ReviewPeriod supports multiple frequencies", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("enum ReviewFrequency");
      expect(schema).toContain("WEEKLY");
      expect(schema).toContain("MONTHLY");
      expect(schema).toContain("QUARTERLY");
      expect(schema).toContain("ANNUAL");
   });

   it("KpiTemplate supports versioning", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model KpiTemplate");
      expect(schema).toContain("version");
      expect(schema).toContain("effectiveFrom");
      expect(schema).toContain("effectiveUntil");
   });

   it("KPI types are defined", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("enum KpiType");
      expect(schema).toContain("MANUAL");
      expect(schema).toContain("HYBRID");
      expect(schema).toContain("SYSTEM");
   });

   it("PerformanceEvidence supports cross-module references", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model PerformanceEvidence");
      expect(schema).toContain("sourceModule");
      expect(schema).toContain("entityType");
      expect(schema).toContain("entityId");
   });
});

describe("Review Period Model", () => {
   it("ReviewPeriod has required fields", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model ReviewPeriod");
      expect(schema).toContain("type");
      expect(schema).toContain("startDate");
      expect(schema).toContain("endDate");
      expect(schema).toContain("status");
      expect(schema).toContain("scoringDeadline");
      expect(schema).toContain("approvalDeadline");
   });

   it("ReviewPeriodStatus has all required states", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("enum ReviewPeriodStatus");
      expect(schema).toContain("UPCOMING");
      expect(schema).toContain("OPEN");
      expect(schema).toContain("SCORING");
      expect(schema).toContain("APPROVAL");
      expect(schema).toContain("CLOSED");
   });
});

describe("Structured Comments", () => {
   it("WeeklyScore supports structured comments", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("whatWentWell");
      expect(schema).toContain("improvementAreas");
      expect(schema).toContain("nextPeriodFocus");
      expect(schema).toContain("employeeComment");
   });
});

describe("Template Versioning Uniqueness", () => {
   it("KpiTemplate has unique constraint on role + version", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("@@unique([roleId, version])");
   });
});
