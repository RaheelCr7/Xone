import { describe, expect, it } from "vitest";
import { latestReleaseBoundary, projectReleaseBoundary, releaseDateForDisplay, isReleaseAfterProjectEnd } from "@/lib/resource/releaseDates";
const day = (date: string) => new Date(`${date}T00:00:00Z`);
const row = (end: string | null, extra = {}) => ({ allocationPercentage: 100, startDate: day("2026-12-01"), plannedReleaseDate: end ? day(end) : null, actualReleaseDate: null, status: "ACTIVE", ...extra });
describe("project-based release dates", () => {
   it("keeps an explicit release or falls back to the first day after the project end", () => {
      expect(projectReleaseBoundary(null, day("2026-12-31"))).toEqual(day("2027-01-01"));
      expect(projectReleaseBoundary(day("2026-12-20"), day("2026-12-31"))).toEqual(day("2026-12-20"));
      expect(projectReleaseBoundary(null, null)).toBeNull();
   });
   it("uses the latest release across shared projects and future commitments", () => {
      expect(latestReleaseBoundary([row("2026-12-20"), row("2027-02-01"), row("2027-03-01", { startDate: day("2027-02-01"), status: "PLANNED" })], day("2026-12-08"))).toEqual(day("2027-03-01"));
   });
   it("ignores cancelled or ended assignments and leaves unknown project ends unknown", () => {
      expect(latestReleaseBoundary([row("2026-12-20"), row("2027-03-01", { status: "CANCELLED" })], day("2026-12-08"))).toEqual(day("2026-12-20"));
      expect(latestReleaseBoundary([row("2026-12-20"), row(null)], day("2026-12-08"))).toBeNull();
      expect(latestReleaseBoundary([row("2026-12-01")], day("2026-12-08"))).toBeNull();
   });
   it("caps legacy release boundaries and displays release on the project end, not the following free day", () => {
      expect(projectReleaseBoundary(day("2027-02-01"), day("2026-12-31"))).toEqual(day("2027-01-01"));
      expect(releaseDateForDisplay(day("2027-01-01"), day("2026-12-31"))).toEqual(day("2026-12-31"));
      expect(isReleaseAfterProjectEnd(day("2026-12-31"), day("2026-12-31"))).toBe(false);
      expect(isReleaseAfterProjectEnd(day("2027-01-01"), day("2026-12-31"))).toBe(true);
   });

});
