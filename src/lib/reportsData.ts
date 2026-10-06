import "server-only";

import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { avatarUrl } from "@/lib/avatarUrl";
import { canViewStaffLevel, type UserWithRole } from "@/lib/auth";
import { getPerformanceScope } from "@/lib/authorization";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
import type { ReportPerson, ReportProject } from "@/lib/reportsCore";
import { accountLabel } from "@/lib/accountLabel";

const CURRENT_ASSIGNMENT_STATUSES = ["PLANNED", "ACTIVE", "RELEASE_SCHEDULED"] as const;

export interface ReportsData {
  people: ReportPerson[];
  projects: ReportProject[];
  periods: string[];
  threshold: number;
  streak: number;
}

/** Everything the Reports page shows, limited to the people the viewer may see scores for. */
export async function loadReportsData(user: UserWithRole): Promise<ReportsData> {
  const showLevel = canViewStaffLevel(user);
  const [scopeIds, policy] = await Promise.all([getPerformanceScope(user), getScoringPolicy()]);

  const [users, scores, assignments] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: scopeIds } },
      include: { role: true, department: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.weeklyScore.findMany({
      where: { targetUserId: { in: scopeIds } },
      orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
      include: { scoreItems: { orderBy: { order: "asc" } }, scorer: true, reviewPeriod: { select: { label: true } } },
    }),
    prisma.projectResourceAssignment.findMany({
      where: { status: { in: [...CURRENT_ASSIGNMENT_STATUSES] }, actualReleaseDate: null, project: { status: { not: "CANCELLED" } } },
      select: {
        userId: true,
        projectId: true,
        projectTeam: { select: { id: true, name: true, teamLead: { select: { fullName: true } } } },
        project: {
          select: {
            id: true,
            projectCode: true,
            name: true,
            status: true,
            startDate: true,
            expectedEndDate: true,
            developmentManager: { select: { fullName: true } },
            projectManager: { select: { fullName: true } },
          },
        },
      },
    }),
  ]);

  const scoresByPerson = new Map<number, ReportPerson["scores"]>();
  const periodSeen = new Set<string>();
  const periods: string[] = [];
  for (const score of scores) {
    const period = scorePeriodLabel(score);
    if (!periodSeen.has(period)) {
      periodSeen.add(period);
      periods.push(period);
    }
    const list = scoresByPerson.get(score.targetUserId) ?? [];
    list.push({
      id: score.id,
      period,
      status: score.status,
      percent: score.averagePercent,
      scorer: score.scorer.fullName,
      comment: score.comment,
      submittedOn: format(score.submittedAt, "d MMM"),
      items: score.scoreItems.map((item) => ({ text: item.kpiText, rating: item.rating })),
    });
    scoresByPerson.set(score.targetUserId, list);
  }

  const people: ReportPerson[] = users.map((person) => ({
    id: person.id,
    name: person.fullName,
    username: person.username,
    subtitle: (showLevel ? person.role?.name : person.jobTitle) ?? accountLabel(person),
    department: person.department?.name ?? null,
    imageUrl: avatarUrl(person) ?? null,
    isSelf: person.id === user.id,
    scores: scoresByPerson.get(person.id) ?? [],
  }));

  const visible = new Set(scopeIds);
  const byProject = new Map<number, {
    project: (typeof assignments)[number]["project"];
    teams: Map<string, { name: string; lead: string | null; memberIds: Set<number> }>;
    hidden: Set<number>;
  }>();
  for (const assignment of assignments) {
    const entry = byProject.get(assignment.projectId) ?? { project: assignment.project, teams: new Map(), hidden: new Set<number>() };
    byProject.set(assignment.projectId, entry);
    if (!visible.has(assignment.userId)) {
      entry.hidden.add(assignment.userId);
      continue;
    }
    const teamKey = assignment.projectTeam ? String(assignment.projectTeam.id) : "none";
    const team = entry.teams.get(teamKey) ?? {
      name: assignment.projectTeam?.name ?? "No team",
      lead: assignment.projectTeam?.teamLead?.fullName ?? null,
      memberIds: new Set<number>(),
    };
    team.memberIds.add(assignment.userId);
    entry.teams.set(teamKey, team);
  }

  const projects: ReportProject[] = [...byProject.values()]
    .filter((entry) => entry.teams.size > 0)
    .map(({ project, teams, hidden }) => ({
      id: project.id,
      code: project.projectCode,
      name: project.name,
      status: project.status,
      start: project.startDate ? format(project.startDate, "d MMM yyyy") : null,
      end: project.expectedEndDate ? format(project.expectedEndDate, "d MMM yyyy") : null,
      developmentManager: project.developmentManager?.fullName ?? null,
      projectManager: project.projectManager?.fullName ?? null,
      hiddenMembers: hidden.size,
      teams: [...teams.values()].map((team) => ({ name: team.name, lead: team.lead, memberIds: [...team.memberIds] })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    people,
    projects,
    periods,
    threshold: policy.dangerThresholdPercent,
    streak: Math.max(1, policy.dangerConsecutiveWeeks),
  };
}
