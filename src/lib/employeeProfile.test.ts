import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { canViewResourceUser } from "@/lib/authorization";
import { getAuthorizedEmployeeProfile } from "@/lib/employeeProfile";
import type { UserWithRole } from "@/lib/auth";
vi.mock("@/lib/authorization", () => ({ canViewResourceUser: vi.fn() }));
const actor = (caps = {}) => ({ id: 159, isSuperAdmin: false, role: caps }) as UserWithRole;
beforeEach(() => { vi.clearAllMocks(); vi.mocked(canViewResourceUser).mockResolvedValue(true); vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 64, fullName: "Employee" } as never); });
it("denies profile details without a profile or employee-management permission", async () => {
 expect(await getAuthorizedEmployeeProfile(actor({ canViewAllResources: true }),64)).toBeNull();
 expect(prisma.user.findUnique).not.toHaveBeenCalled();
});
it("requires resource visibility in addition to the read-only profile permission", async () => {
 vi.mocked(canViewResourceUser).mockResolvedValue(false);
 expect(await getAuthorizedEmployeeProfile(actor({ canViewEmployeeProfiles: true }),64)).toBeNull();
 expect(canViewResourceUser).toHaveBeenCalled();expect(prisma.user.findUnique).not.toHaveBeenCalled();
});
it("allows a privileged scoped viewer and selects only business profile fields", async () => {
 expect(await getAuthorizedEmployeeProfile(actor({ canViewEmployeeProfiles: true }),64)).toMatchObject({ id: 64 });
 const query=vi.mocked(prisma.user.findUnique).mock.calls[0][0];
 expect(query?.select).toMatchObject({ email: true, phoneNumber: true, joiningDate: true });
 for(const field of ["passwordHash","profileImage","grade","sessionVersion","adminRoleId"]) expect(query?.select).not.toHaveProperty(field);
 expect(query).not.toHaveProperty("include");
});
it("retains existing full employee-management access without a separate resource grant", async () => {
 expect(await getAuthorizedEmployeeProfile(actor({ canManageUsers: true }),64)).toMatchObject({ id: 64 });
 expect(canViewResourceUser).not.toHaveBeenCalled();
});
it.each([0,-1,NaN,1.5])("rejects invalid employee IDs before querying (%s)",async id=>{
 expect(await getAuthorizedEmployeeProfile(actor({ canViewEmployeeProfiles: true }),id)).toBeNull();expect(prisma.user.findUnique).not.toHaveBeenCalled();
});
