import { describe, expect, it } from "vitest";
import {
  attentionItems,
  bandOf,
  hasLowStreak,
  projectRollup,
  scoreForPeriod,
  stateOf,
  summarizePeople,
  trendOf,
  type ReportPerson,
  type ReportProject,
  type ReportScore,
  type ReportStatus,
} from "./reportsCore";

function score(period: string, percent: number, status: ReportStatus = "APPROVED"): ReportScore {
  return { id: Math.round(percent * 100) + period.length, period, status, percent, scorer: "Lead", comment: null, submittedOn: "1 Jan", items: [] };
}

function person(id: number, scores: ReportScore[]): ReportPerson {
  return { id, name: `P${id}`, username: `p${id}`, subtitle: "Dev", department: null, imageUrl: null, isSelf: false, scores };
}

describe("bandOf", () => {
  it("classifies against the threshold and the strong line", () => {
    expect(bandOf(null, 70)).toBe("none");
    expect(bandOf(69, 70)).toBe("low");
    expect(bandOf(70, 70)).toBe("ok");
    expect(bandOf(84, 70)).toBe("ok");
    expect(bandOf(85, 70)).toBe("strong");
  });

  it("never calls a score strong below a high threshold", () => {
    expect(bandOf(88, 90)).toBe("low");
    expect(bandOf(90, 90)).toBe("strong");
  });
});

describe("scoreForPeriod and stateOf", () => {
  const p = person(1, [score("W2", 80, "PENDING"), score("W1", 60)]);

  it("returns the newest score for latest and the matching one for a label", () => {
    expect(scoreForPeriod(p, "latest")?.period).toBe("W2");
    expect(scoreForPeriod(p, "W1")?.percent).toBe(60);
    expect(scoreForPeriod(p, "W9")).toBeNull();
  });

  it("maps a missing score to NONE", () => {
    expect(stateOf(null)).toBe("NONE");
    expect(stateOf(p.scores[0])).toBe("PENDING");
  });
});

describe("trendOf", () => {
  it("returns oldest to newest, limited to the count", () => {
    const p = person(1, [score("W4", 90), score("W3", 80), score("W2", 70), score("W1", 60)]);
    expect(trendOf(p)).toEqual([60, 70, 80, 90]);
    expect(trendOf(p, 2)).toEqual([80, 90]);
  });
});

describe("hasLowStreak", () => {
  it("needs the last N reviews all below the threshold", () => {
    const low = person(1, [score("W3", 50), score("W2", 60), score("W1", 90)]);
    expect(hasLowStreak(low, 70, 2)).toBe(true);
    expect(hasLowStreak(low, 70, 3)).toBe(false);
    expect(hasLowStreak(person(2, [score("W1", 10)]), 70, 2)).toBe(false);
  });
});

describe("summarizePeople", () => {
  it("counts states, rounds the average and ignores people with no review", () => {
    const people = [
      person(1, [score("W1", 90)]),
      person(2, [score("W1", 55, "PENDING")]),
      person(3, [score("W1", 40, "REJECTED")]),
      person(4, []),
    ];
    expect(summarizePeople(people, "latest", 70)).toEqual({
      reviewed: 3,
      average: 62,
      awaitingApproval: 1,
      changesRequested: 1,
      noReview: 1,
      belowTarget: 2,
    });
  });

  it("has no average when nobody is reviewed", () => {
    expect(summarizePeople([person(1, [])], "latest", 70).average).toBeNull();
  });
});

describe("attentionItems", () => {
  it("orders changes requested, low streak, no review, then awaiting approval", () => {
    const people = [
      person(1, [score("W1", 80, "PENDING")]),
      person(2, []),
      person(3, [score("W2", 50), score("W1", 40)]),
      person(4, [score("W1", 80, "REJECTED")]),
    ];
    const items = attentionItems(people, "latest", 70, 2);
    expect(items.map((i) => [i.personId, i.kind])).toEqual([
      [4, "changes_requested"],
      [3, "low_streak"],
      [2, "no_review"],
      [1, "awaiting_approval"],
    ]);
  });

  it("words a missing review by period", () => {
    const [item] = attentionItems([person(1, [score("W1", 80)])], "W9", 70, 2);
    expect(item.message).toBe("No review for W9");
  });
});

describe("projectRollup", () => {
  const project: ReportProject = {
    id: 1,
    code: "P-1",
    name: "Alpha",
    status: "ACTIVE",
    start: null,
    end: null,
    developmentManager: null,
    projectManager: null,
    hiddenMembers: 0,
    teams: [
      { name: "Core", lead: "Lead", memberIds: [1, 2] },
      { name: "QA", lead: null, memberIds: [3, 99] },
    ],
  };
  const byId = new Map([
    [1, person(1, [score("W1", 90)])],
    [2, person(2, [score("W1", 60, "PENDING")])],
    [3, person(3, [])],
  ]);

  it("averages visible members, skips unknown ids and counts outstanding reviews", () => {
    const r = projectRollup(project, byId, "latest", 70);
    expect(r.memberCount).toBe(3);
    expect(r.reviewed).toBe(2);
    expect(r.average).toBe(75);
    expect(r.onTargetPercent).toBe(50);
    expect(r.bands).toEqual({ strong: 1, ok: 0, low: 1, none: 1 });
    expect(r.outstanding).toBe(2);
    expect(r.teams[1].members).toHaveLength(1);
  });

  it("has no average when nobody has a review in the period", () => {
    const r = projectRollup(project, byId, "W9", 70);
    expect(r.average).toBeNull();
    expect(r.onTargetPercent).toBeNull();
    expect(r.outstanding).toBe(3);
  });
});
