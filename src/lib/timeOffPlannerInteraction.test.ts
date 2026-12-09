// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import AssignmentTimeline from "@/components/AssignmentTimeline";
import type { TimelineData } from "@/lib/timelineView";

it("opens the absence planner and switches to the affected project's coverage", async () => {
   Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
   const container = document.createElement("div"); document.body.append(container);
   const root = createRoot(container);
   const data: TimelineData = { span: 14, todayOff: 0, ticks: [], workingOffsets: [0, 1, 2, 3, 4, 7, 8, 9, 10, 11], people: [{ userId: 2, name: "Engineer One", subtitle: "Engineer", booked: 100, freeFromOff: null, freeFromLabel: null, items: [{ id: 1, projectId: 10, projectName: "Atlas", percent: 100, startOff: 0, endOff: 14, startLabel: "1 Dec", endLabel: "14 Dec", teamLead: "Head", startsLater: false }], leave: [{ id: 1, startOff: 2, endOff: 4, label: "3–4 Dec", resumeLabel: "5 Dec" }] }] };
   try {
      await act(async () => root.render(createElement(AssignmentTimeline, { data, totalPeople: 1, nav: { rangeText: "1–14 Dec", prevHref: "#", nextHref: "#", todayHref: "#", onDefaultWindow: true, ranges: [] } })));
      const plan = [...container.querySelectorAll("button")].find(button => button.textContent === "Plan time off")!;
      await act(async () => plan.click());
      expect(container.querySelector('[data-testid="project-time-off-row"]')?.textContent).toContain("Engineer One");
      expect(container.querySelector('[data-testid="project-time-off-row"]')?.textContent).toContain("5 Dec");
      const coverage = [...container.querySelectorAll("button")].find(button => button.textContent === "See project coverage")!;
      await act(async () => coverage.click());
      expect(container.querySelector('[data-testid="timeline-group-10"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="project-time-off-row"]')).toBeNull();
   } finally { await act(async () => root.unmount()); container.remove(); }
});
