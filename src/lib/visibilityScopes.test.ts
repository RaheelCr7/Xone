import { describe, expect, it } from "vitest";
import { visibleProjectResourceIds, type VisibilityProject } from "@/lib/resourceVisibility";
import { canOpenDepartment, departmentVisibility } from "@/lib/departmentVisibility";
import type { UserWithRole } from "@/lib/auth";
const now = new Date("2026-12-09T07:00:00Z");
const booking = (userId: number, extra = {}) => ({ userId, allocationPercentage: 100, status: "ACTIVE", startDate: new Date("2026-12-01"), plannedReleaseDate: null, actualReleaseDate: null, ...extra });
const project = (id: number, extra = {}): VisibilityProject => ({ id, status: "ACTIVE", expectedEndDate: new Date("2027-05-31"), developmentManagerUserId: 20, projectManagerUserId: 21, deliveryManagerUserId: 22, hopUserId: null, teams: [{ active: true, teamLeadUserId: 23 }], assignments: [booking(2), booking(4), booking(5, { startDate: new Date("2027-01-01") }), booking(6, { status: "RELEASED" })], ...extra });
describe("project-wise resource visibility", () => {
 it("includes project colleagues and leadership, including future valid assignments, without unrelated projects", () => {
  const result = visibleProjectResourceIds([project(1), project(2, { developmentManagerUserId: 30, assignments: [booking(8)] })], 2, now);
  expect(result).toEqual(expect.arrayContaining([2,4,5,20,21,22,23]));
  expect(result).not.toContain(6); expect(result).not.toContain(8); expect(result).not.toContain(30);
 });
 it("does not grant access through released assignments, ended or cancelled projects", () => {
  expect(visibleProjectResourceIds([project(1, { assignments: [booking(2, { status: "RELEASED" }),booking(4)] }), project(2,{ status: "CANCELLED" }), project(3,{ expectedEndDate: new Date("2026-11-30") })],2,now)).toEqual([2]);
 });
 it.each(["developmentManagerUserId", "projectManagerUserId", "deliveryManagerUserId", "hopUserId"])("allows named project leadership through %s", key => {
  expect(visibleProjectResourceIds([project(1,{ [key]: 99 })],99,now)).toContain(4);
 });
 it("does not keep access through stale leadership references after release", () => {
  expect(visibleProjectResourceIds([project(1,{ projectManagerUserId: 2, assignments: [booking(2,{ status: "RELEASED" }),booking(4)] })],2,now)).toEqual([2]);
 });
 it("respects explicit project restrictions for an all-resources viewer", () => {
  const result = visibleProjectResourceIds([project(1),project(2,{ assignments: [booking(90)] })],99,now,[2]);
  expect(result).toContain(90); expect(result).not.toContain(4);
  expect(visibleProjectResourceIds([project(1)],99,now,[])).toEqual([99]);
 });
});
describe("department visibility", () => {
 const actor = (caps = {}, departmentId: number | null = 11) => ({ isSuperAdmin: false, role: caps, departmentId }) as UserWithRole;
 it("limits own-department roles and rejects direct URLs for another department", () => {
  const person = actor({ canViewDepartments: true });
  expect(departmentVisibility(person)).toEqual([11]);
  expect(canOpenDepartment(person,11)).toBe(true); expect(canOpenDepartment(person,12)).toBe(false);
 });
 it("does not turn an unassigned department or editing permission into all-department access", () => {
  expect(departmentVisibility(actor({ canViewDepartments: true },null))).toEqual([]);
  expect(departmentVisibility(actor({ canManageDepartments: true }))).toEqual([]);
 });
 it("allows all-department roles and explicit Super Admins", () => {
  expect(departmentVisibility(actor({ canViewAllDepartments: true }))).toBeNull();
  expect(departmentVisibility({ ...actor(), isSuperAdmin: true })).toBeNull();
 });
});
