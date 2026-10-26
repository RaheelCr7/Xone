import { describe, expect, it } from "vitest";
import { DomainError, isDomainError } from "./errors";
import { LeaveError } from "./leave/leaveService";
import { LeaveRuleError } from "./leave/leaveRules";
import { ResourceCommandError } from "./resourceAssignments";
import { ReviewWorkflowError, ScoreSubmissionError } from "./scoring";
import { ScoreOverrideError } from "./performance/scoreOverride";
import { LeadershipRuleError } from "./projectLeadershipRules";
import { ProjectDepartmentError } from "./reporting/projectDepartments";
import { RevisionPlanError } from "./resourceRevisionMath";

describe("DomainError", () => {
  it("keeps the message, a code and the subclass name", () => {
    const error = new LeaveError("Choose a leave type.");
    expect(error.message).toBe("Choose a leave type.");
    expect(error.code).toBe("LEAVE");
    expect(error.name).toBe("LeaveError");
    expect(error).toBeInstanceOf(Error);
    expect(isDomainError(error)).toBe(true);
  });

  it("every domain error class in the app extends it", () => {
    const classes = [LeaveError, LeaveRuleError, ResourceCommandError, ReviewWorkflowError, ScoreSubmissionError, ScoreOverrideError, LeadershipRuleError, ProjectDepartmentError, RevisionPlanError];
    for (const Klass of classes) expect(new Klass("x")).toBeInstanceOf(DomainError);
    expect(new Set(classes.map((Klass) => new Klass("x").code)).size).toBe(classes.length);
  });

  it("does not claim ordinary errors", () => {
    expect(isDomainError(new Error("boom"))).toBe(false);
    expect(isDomainError("boom")).toBe(false);
  });
});
