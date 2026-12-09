// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import MyProjectsList from "@/components/MyProjectsList";
import type { MyProjectSummary } from "@/lib/projectAccess";

let container: HTMLDivElement;
let root: Root;
const project = (id: number, name: string, start: string): MyProjectSummary => ({
   projectId: id, name, projectCode: `P-${id}`, status: "ACTIVE", developmentManagerName: "Manager", teamLeadNames: ["Head One"], relations: ["RESOURCE"], peopleCount: 5,
   myAssignments: [{ assignmentId: id, allocationPercentage: 50, startDate: new Date(start), plannedReleaseDate: new Date("2027-05-31"), status: "ACTIVE", projectRole: "Engineer", teamLeadName: "Head One", isLeadershipBooking: false }],
});
beforeEach(async () => {
   Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
   container = document.createElement("div"); document.body.append(container); root = createRoot(container);
   await act(async () => { root.render(createElement(MyProjectsList, { today: "2026-12-08T12:00:00Z", projects: [project(1, "Atlas", "2026-12-01"), project(2, "Beacon", "2026-12-20")] })); });
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const cards = () => [...container.querySelectorAll('[data-testid="my-project-card"]')];
it("filters current and upcoming projects without navigating away", async () => {
   const upcoming = [...container.querySelectorAll("button")].find(button => button.textContent?.startsWith("upcoming"))!;
   await act(async () => upcoming.click());
   expect(cards()).toHaveLength(1); expect(cards()[0].textContent).toContain("Beacon");
   const current = [...container.querySelectorAll("button")].find(button => button.textContent?.startsWith("current"))!;
   await act(async () => current.click());
   expect(cards()).toHaveLength(1); expect(cards()[0].textContent).toContain("Atlas");
});
it("searches projects and can clear an empty result", async () => {
   const search = container.querySelector("input")!;
   await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "Missing project");
      search.dispatchEvent(new Event("input", { bubbles: true }));
   });
   expect(cards()).toHaveLength(0);
   const clear = [...container.querySelectorAll("button")].find(button => button.textContent === "Clear filters")!;
   await act(async () => clear.click());
   expect(cards()).toHaveLength(2);
});
it("shows Rizwan's employee role instead of generic leadership labels", async () => {
   const rizwan = { ...project(3, "NGG", "2026-12-08"), employeeRole: "Tech Lead", teamLeadNames: ["Rizwan Karim"], teamLeadRoles: [{ fullName: "Rizwan Karim", roleName: "Tech Lead" }], relations: ["TEAM_LEAD"] as MyProjectSummary["relations"] };
   rizwan.myAssignments[0].teamLeadName = "Rizwan Karim";
   rizwan.myAssignments[0].projectRole = "Team Lead";
   await act(async () => root.render(createElement(MyProjectsList, { today: "2026-12-08T12:00:00Z", projects: [rizwan] })));
   const card = cards()[0];
   expect(card.textContent).toContain("Tech Lead");
   expect(card.textContent).not.toContain("Head");
   expect(card.textContent).not.toContain("Team Lead");
   expect(card.querySelector('[data-testid="my-project-tl"]')?.textContent).toBe("Tech Lead: Rizwan Karim");
});

it("offers every assigned resource a direct link to their project team", () => {
 for (const card of cards()) {
   const link = [...card.querySelectorAll("a")].find(a => a.textContent === "View project team");
   expect(link).toBeDefined();
   expect(link?.getAttribute("href")).toMatch(/^\/resources\/my-projects\/\d+#project-team$/);
 }
});
