import { describe, expect, it } from "vitest";
import { visibleWorkspaceTabs } from "./resourceWorkspace";

const keys = (caps: string[]) => visibleWorkspaceTabs((c) => caps.includes(c)).map((t) => t.key);

describe("visibleWorkspaceTabs", () => {
   it("shows only the enabled navigation tabs even with every capability", () => {
      expect(visibleWorkspaceTabs(() => true).map((t) => t.key)).toEqual(["overview", "allocation", "timeline", "bench"]);
   });
   it("shows nothing without any capability", () => {
      expect(keys([])).toEqual([]);
   });
   it("gives a resource viewer the people tabs but not the admin tabs", () => {
      expect(keys(["canViewResources"])).toEqual(["overview", "allocation", "timeline", "bench"]);
   });
   it("keeps Requests, Demand and Forecast hidden despite their capabilities", () => {
      expect(keys(["canCreateRequest", "canManageRequests", "canViewCapacity", "canViewDemandAnalytics"])).toEqual([]);
   });
   it("keeps Organisation and Skills hidden despite their capabilities", () => {
      expect(keys(["canManageRequests", "canViewForecast", "canViewSkillsMatrix"])).toEqual([]);
   });
   it("only the people tabs use the shared filters", () => {
      expect(visibleWorkspaceTabs(() => true).filter((t) => t.filters).map((t) => t.key)).toEqual(["overview", "allocation", "timeline", "bench"]);
   });
});
