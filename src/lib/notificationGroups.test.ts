import { describe, expect, it } from "vitest";
import { NOTIFICATION_EVENTS } from "./notificationEvents";
import { NOTIFICATION_GROUPS, countChangedEvents } from "./notificationGroups";

describe("notification groups", () => {
   it("lists every notification event exactly once", () => {
      const listed = NOTIFICATION_GROUPS.flatMap((g) => g.eventKeys);
      expect(new Set(listed).size).toBe(listed.length);
      expect([...listed].sort()).toEqual(NOTIFICATION_EVENTS.map((e) => e.key).sort());
   });

   it("gives every group a title and no group is empty", () => {
      for (const group of NOTIFICATION_GROUPS) {
         expect(group.title.length).toBeGreaterThan(2);
         expect(group.eventKeys.length).toBeGreaterThan(0);
      }
   });
});

describe("countChangedEvents", () => {
   it("counts events whose state differs", () => {
      expect(countChangedEvents(new Set(["SCORE_APPROVED", "LEAVE_DECIDED"]), new Set(["SCORE_APPROVED", "LEAVE_CANCELLED"]))).toBe(2);
   });

   it("is zero when unchanged", () => {
      expect(countChangedEvents(new Set(["SCORE_APPROVED"]), new Set(["SCORE_APPROVED"]))).toBe(0);
   });
});
