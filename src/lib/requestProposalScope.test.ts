import { describe, expect, it } from "vitest";
import { canProposeToRequest, canViewRequestDetail } from "@/lib/requestVisibility";
import type { UserWithRole } from "@/lib/auth";

function actor(id: number, capabilities: Record<string, boolean> = {}, state: { isActive?: boolean; isSuspended?: boolean } = {}): UserWithRole {
  return { id, isSuperAdmin: false, isActive: state.isActive ?? true, isSuspended: state.isSuspended ?? false, adminRole: capabilities } as unknown as UserWithRole;
}

const ownTeam = { status: "UNDER_REVIEW", requestedByUserId: 7, projectTeam: { teamLeadUserId: 2 } };
const otherTeam = { status: "UNDER_REVIEW", requestedByUserId: 2, projectTeam: { teamLeadUserId: 3 } };

describe("candidate proposal scope", () => {
  it("allows a capable current team lead even when another actor created the request", () => {
    expect(canProposeToRequest(actor(2, { canProposeCandidates: true, canCreateRequest: true }), ownTeam)).toBe(true);
  });
  it("denies a team lead without proposal capability", () => {
    expect(canProposeToRequest(actor(2, { canCreateRequest: true }), ownTeam)).toBe(false);
  });
  it("denies a capable lead outside the request's current team even if they created it", () => {
    const lead = actor(2, { canProposeCandidates: true, canCreateRequest: true });
    expect(canProposeToRequest(lead, otherTeam)).toBe(false);
    expect(canViewRequestDetail(lead, otherTeam)).toBe(true);
  });
  it("denies an ordinary employee", () => {
    expect(canProposeToRequest(actor(2), ownTeam)).toBe(false);
  });
  it("denies inactive and suspended actors", () => {
    expect(canProposeToRequest(actor(2, { canProposeCandidates: true }, { isActive: false }), ownTeam)).toBe(false);
    expect(canProposeToRequest(actor(2, { canProposeCandidates: true }, { isSuspended: true }), ownTeam)).toBe(false);
  });
  it("denies terminal requests", () => {
    for (const status of ["FULFILLED", "REJECTED", "CANCELLED"]) {
      expect(canProposeToRequest(actor(2, { canProposeCandidates: true }), { ...ownTeam, status })).toBe(false);
    }
  });
  it("keeps Resource Manager global proposal authority without granting it to a lead", () => {
    expect(canProposeToRequest(actor(8, { canManageRequests: true }), ownTeam)).toBe(true);
    expect(canProposeToRequest(actor(2, { canProposeCandidates: true }), otherTeam)).toBe(false);
  });
});
