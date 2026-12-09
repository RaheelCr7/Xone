import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import Page from "@/app/admin/users/[userId]/page";
import { hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizedEmployeeProfile } from "@/lib/employeeProfile";
const actor = { id: 159, isSuperAdmin: false };
vi.mock("@/lib/auth", async original => ({ ...await original<typeof import("@/lib/auth")>(), requireAnyCapability: vi.fn(async () => actor), canViewStaffLevel: vi.fn(() => true), hasCapability: vi.fn((_actor, capability) => capability === "canViewEmployeeProfiles") }));
vi.mock("@/lib/employeeProfile", () => ({ getAuthorizedEmployeeProfile: vi.fn() }));
vi.mock("@/lib/hierarchy", () => ({ getDirectReports: vi.fn(async()=>[]), getApprovalChain: vi.fn(async()=>[]), getAllDescendants: vi.fn(async()=>[]) }));
vi.mock("@/lib/projectScope", () => ({ getUserProjectRelations: vi.fn(async()=>[]), getUserProjectScopeOverride: vi.fn(async()=>null) }));
vi.mock("@/lib/resource/public", () => ({ getLiveAllocation: vi.fn(async()=>({ projects:0,percent:0 })) }));
const render = async (tab="overview") => renderToStaticMarkup(await Page({ params: Promise.resolve({userId:"64"}),searchParams:Promise.resolve({tab}) }));
beforeEach(()=>{
 vi.clearAllMocks();
 actor.isSuperAdmin = false;
 vi.mocked(prisma.role.findMany).mockResolvedValue([]);
 vi.mocked(hasCapability).mockImplementation((_actor, capability) => capability === "canViewEmployeeProfiles");
 vi.mocked(getAuthorizedEmployeeProfile).mockResolvedValue({id:64} as never);
 vi.mocked(prisma.user.findUnique).mockResolvedValue({id:64,fullName:"Employee",jobTitle:"Project Manager",isSuperAdmin:false,isActive:true,isSuspended:false,roleId:49,role:{id:49,name:"Project Manager",isTopOfHierarchy:false},departmentId:8,department:{id:8,name:"Operations",kind:"SHARED_FUNCTION",unit:null},reportsToId:100,reportsTo:{id:100,fullName:"Manager"},employmentType:null,joiningDate:null} as never);
});
it("checks scoped profile access before loading the employee management record",async()=>{
 vi.mocked(getAuthorizedEmployeeProfile).mockResolvedValue(null);
 expect(await render()).toContain("Employee profile unavailable");
 expect(prisma.user.findUnique).not.toHaveBeenCalled();
});
it.each(["access","history"])("keeps profile-only viewers on the shared read-only overview when requesting %s",async tab=>{
 const html=await render(tab);
 expect(html).toContain("Reporting chain");expect(html).toContain("Details");
 expect(html).not.toContain("Reset password");expect(html).not.toContain("Change employee role");
 expect(html).not.toContain('tab=access');expect(html).not.toContain('tab=history');
 expect(html).toContain('href="/resources/64"');
 expect(prisma.auditLog.findMany).not.toHaveBeenCalled();expect(prisma.project.findMany).not.toHaveBeenCalled();
});

it.each(["canResetPasswords", "canSuspendUsers"] as const)("shows only the account tool granted by %s", async permission => {
 vi.mocked(hasCapability).mockImplementation((_actor, capability) => capability === permission);
 const html = await render("history");
 expect(html).toContain("Reporting chain");
 expect(html).not.toContain("View history");
 expect(html).not.toContain("tab=history");
 expect(html).not.toContain("tab=access");
 expect(html).not.toContain("Change employee role");
 expect(html.includes("Reset password")).toBe(permission === "canResetPasswords");
 expect(html.includes("Suspend")).toBe(permission === "canSuspendUsers");
 expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
});
it("does not load project access choices for role managers", async () => {
 vi.mocked(hasCapability).mockImplementation((_actor, capability) => capability === "canManageAdminRoles");
 const html = await render("access");
 expect(html).toContain("Edit employee role permissions");
 expect(html).not.toContain("Reset password");
 expect(html).not.toContain("Change employee role");
 expect(html).not.toContain("Danger zone");
 expect(prisma.project.findMany).not.toHaveBeenCalled();
});
it("hides protected account actions from employee managers who are not Super Admin", async () => {
 vi.mocked(hasCapability).mockReturnValue(true);
 const target = await prisma.user.findUnique({where:{id:64}});
 vi.mocked(prisma.user.findUnique).mockResolvedValue({...target,isSuperAdmin:true,isAdmin:true,roleId:null} as never);
 const html = await render("access");
 expect(html).not.toContain("Reset password");
 expect(html).not.toContain("Change employee role");
 expect(html).not.toContain("Danger zone");
 expect(html).not.toContain("Contact &amp; picture");
 expect(html).not.toContain("Save project access");
});
it("does not offer self removal or suspension", async () => {
 vi.mocked(hasCapability).mockReturnValue(true);
 const target = await prisma.user.findUnique({where:{id:64}});
 vi.mocked(prisma.user.findUnique).mockResolvedValue({...target,id:actor.id} as never);
 const html = await render("access");
 expect(html).not.toContain("Danger zone");
 expect(html).not.toContain("Suspend");
});
it("shows employee management tools and history when granted", async () => {
 vi.mocked(hasCapability).mockImplementation((_actor, capability) => capability === "canManageUsers");
 const html = await render("access");
 expect(html).toContain("Contact &amp; picture");
 expect(html).toContain("Change employee role");
 expect(html).toContain("tab=history");
 expect(html).not.toContain("Edit employee role permissions");
 expect(html).not.toContain("Reset password");
});
