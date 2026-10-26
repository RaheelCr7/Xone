import { afterEach, describe, expect, it } from "vitest";
import { applyOrganizationTimezone, isValidTimezone } from "@/lib/timezone";
import { localCalendarDay } from "@/lib/leave/leaveRules";
import { getHorizonDate } from "@/lib/resourceForecast";
import { ownershipDateForPeriod } from "@/lib/performance/scoringOwnershipCore";

const original = process.env.TZ;
afterEach(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });

describe("F4 organization timezone", () => {
   it("validates IANA zones and ignores invalid ones without crashing", () => {
      expect(isValidTimezone("Asia/Karachi")).toBe(true);
      expect(isValidTimezone("Mars/Olympus")).toBe(false);
      const env: Record<string, string | undefined> = { APP_TIMEZONE: "Mars/Olympus", TZ: "UTC" };
      const result = applyOrganizationTimezone(env);
      expect(result.configured).toBe(false);
      expect(result.error).toMatch(/not a valid/);
      expect(env.TZ).toBe("UTC");
   });

   it("does nothing when unset", () => {
      const env: Record<string, string | undefined> = {};
      expect(applyOrganizationTimezone(env)).toMatchObject({ configured: false, timezone: null });
      expect(env.TZ).toBeUndefined();
   });

   it("pins the process timezone so 'today' is the organization's calendar day", () => {
      // 2026-09-30 22:30 UTC is already Oct 1 in Karachi (UTC+5) but still Sep 30 in Los Angeles.
      const instant = new Date("2026-09-30T22:30:00Z");
      process.env.APP_TIMEZONE = "Asia/Karachi";
      expect(applyOrganizationTimezone().timezone).toBe("Asia/Karachi");
      expect(localCalendarDay(instant).toISOString().slice(0, 10)).toBe("2026-10-01");
      process.env.APP_TIMEZONE = "America/Los_Angeles";
      applyOrganizationTimezone();
      expect(localCalendarDay(instant).toISOString().slice(0, 10)).toBe("2026-09-30");
      delete process.env.APP_TIMEZONE;
   });

   it("leave 'today', forecast horizons and review-period ownership agree under one timezone", () => {
      process.env.APP_TIMEZONE = "Asia/Karachi";
      applyOrganizationTimezone();
      const instant = new Date("2026-09-30T22:30:00Z"); // Oct 1, 03:30 in Karachi
      const leaveDay = localCalendarDay(instant).toISOString().slice(0, 10);
      const horizon = getHorizonDate("TODAY", instant);
      expect(leaveDay).toBe("2026-10-01");
      expect(horizon.getDate()).toBe(1);
      expect(horizon.getMonth()).toBe(9);
      expect(horizon.getHours()).toBe(0);
      // The scoring ownership instant is 1 ms before the period end: an instant, independent of timezone.
      const end = new Date("2026-10-05T00:00:00Z");
      expect(ownershipDateForPeriod({ endDate: end }).getTime()).toBe(end.getTime() - 1);
      delete process.env.APP_TIMEZONE;
   });
});
