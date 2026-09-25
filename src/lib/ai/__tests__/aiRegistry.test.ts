import { describe, expect, it } from "vitest";
import { getToolDefinitions, getToolCount, getToolNames } from "@/lib/ai/toolRegistry";
import { MockAIProvider } from "@/lib/ai/provider";

describe("Tool Registry", () => {
   it("has unique tool names", () => {
      const names = getToolNames();
      const uniqueNames = new Set(names);
      expect(names.length).toBe(uniqueNames.size);
   });

   it("has expected tool count", () => {
      expect(getToolCount()).toBeGreaterThanOrEqual(10);
   });

   it("includes core resource tools", () => {
      const names = getToolNames();
      expect(names).toContain("searchResources");
      expect(names).toContain("getResourceDetails");
      expect(names).toContain("getBenchResources");
      expect(names).toContain("getUpcomingReleases");
   });

   it("includes project tools", () => {
      const names = getToolNames();
      expect(names).toContain("searchProjects");
      expect(names).toContain("getProjectDetails");
   });

   it("includes demand tools", () => {
      const names = getToolNames();
      expect(names).toContain("getOpenResourceRequests");
      expect(names).toContain("getRoleCapacityGaps");
   });

   it("includes forecast tools", () => {
      const names = getToolNames();
      expect(names).toContain("getFutureOverallocation");
      expect(names).toContain("getProjectReleaseRisk");
   });

   it("includes candidate tool", () => {
      const names = getToolNames();
      expect(names).toContain("getCandidatesForRequest");
   });

   it("tool definitions have required fields", () => {
      const defs = getToolDefinitions();
      for (const def of defs) {
         expect(def.name).toBeTruthy();
         expect(def.description).toBeTruthy();
         expect(def.inputSchema).toBeDefined();
         expect(def.inputSchema.type).toBe("object");
      }
   });

   it("no duplicate tool names exist", () => {
      const names = getToolNames();
      const seen = new Set<string>();
      for (const name of names) {
         expect(seen.has(name)).toBe(false);
         seen.add(name);
      }
   });
});

describe("Mock Provider", () => {
   it("responds to bench queries", async () => {
      const provider = new MockAIProvider();
      const response = await provider.generate([{ role: "user", content: "Who is on Bench?" }], []);
      expect(response.toolCalls.length).toBeGreaterThan(0);
      expect(response.toolCalls[0].name).toBe("getBenchResources");
   });

   it("responds to availability queries", async () => {
      const provider = new MockAIProvider();
      const response = await provider.generate([{ role: "user", content: "Who is available in 30 days?" }], []);
      expect(response.toolCalls.length).toBeGreaterThan(0);
   });

   it("responds to skill queries", async () => {
      const provider = new MockAIProvider();
      const response = await provider.generate([{ role: "user", content: "Find Java developers" }], []);
      expect(response.toolCalls.length).toBeGreaterThan(0);
      expect(response.toolCalls[0].name).toBe("searchResources");
   });

   it("returns helpful message for unknown queries", async () => {
      const provider = new MockAIProvider();
      const response = await provider.generate([{ role: "user", content: "random question" }], []);
      expect(response.content).toContain("help");
      expect(response.toolCalls.length).toBe(0);
   });

   it("returns valid response structure", async () => {
      const provider = new MockAIProvider();
      const response = await provider.generate([{ role: "user", content: "test" }], []);
      expect(response).toHaveProperty("content");
      expect(response).toHaveProperty("toolCalls");
      expect(Array.isArray(response.toolCalls)).toBe(true);
   });
});
