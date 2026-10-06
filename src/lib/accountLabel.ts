/** What to call an account that has no staff role: only a real Super Admin gets that label. */
export function accountLabel(user: { role?: { name: string } | null; isSuperAdmin?: boolean | null; adminRole?: { name: string } | null }): string {
   if (user.role?.name) return user.role.name;
   if (user.isSuperAdmin) return "Super Admin";
   return user.adminRole?.name ?? "Team member";
}
