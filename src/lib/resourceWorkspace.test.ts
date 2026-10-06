import { describe, expect, it } from "vitest";
import { visibleWorkspaceTabs } from "./resourceWorkspace";

const keys = (caps: string[]) => visibleWorkspaceTabs((c) => caps.includes(c)).map((t) => t.key);

describe("visibleWorkspaceTabs", () => {
   it("shows everything to someone with every capability", () => {
      expect(visibleWorkspaceTabs(() => true).map((t) => t.key)).toEqual(["overview", "cockpit", "allocation", "timeline", "bench", "requests", "demand", "forecast", "skills"]);
   });
   it("shows nothing without any capability", () => {
      expect(keys([])).toEqual([]);
   });
   it("gives a resource viewer the people tabs but not the admin tabs", () => {
      expect(keys(["canViewResources"])).toEqual(["overview", "allocation", "timeline", "bench"]);
   });
   it("lets a team lead who can raise requests see only Requests", () => {
      expect(keys(["canCreateRequest"])).toEqual(["requests"]);
   });
   it("shows Demand, Forecast and Skills on their own capabilities", () => {
      expect(keys(["canManageRequests", "canViewForecast", "canViewSkillsMatrix"])).toEqual(["cockpit", "demand", "forecast", "skills"]);
   });
   it("only the people tabs use the shared filters", () => {
      expect(visibleWorkspaceTabs(() => true).filter((t) => t.filters).map((t) => t.key)).toEqual(["overview", "allocation", "timeline", "bench", "requests"]);
   });
});
