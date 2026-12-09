/** Display order for the actual titles used by the organisation. No security flags are inferred. */
export const CURRENT_STAFF_ROLE_ORDER: Record<string, number> = {
   "CEO": 1, "Executive Director": 2, "Chief Digital Officer": 2, "Chief Technology Officer": 2,
   "Global Head of PMO": 3, "Head of Architecture & Delivery": 3, "Head Of Digital Delivery": 3,
   "Head of Projects": 3, "Regional Head of Delivery": 3, "Head of Managed Services": 3, "Sales Director - Dubai": 3,
   "Head of Program Management": 4, "Dev Manager": 4, "QA Manager": 4, "Manager Support": 4,
   "Digital Experience Manager": 4, "Senior Finance Manager": 4, "Sr. HR Manager": 4,
   "Commercial Manager": 4, "Business Development Manager": 4, "Client Success Manager": 4,
   "Marketing Consultant": 4, "Tech Lead": 5, "Project Manager": 5, "Assistant Operations Manager": 5,
   "Admin and Operations Supervisor": 5, "Senior Software Engineer": 6, "Senior Product Designer": 6,
   "HR Generalist": 6, "Technical Recruiter": 6,
   "Software Engineer": 7, "Project Coordinator": 7, "QA Engineer": 7, "Business Analyst": 7,
   "Infrastructure Engineer": 7, "IT Helpdesk Officer": 7, "UI/UX Designer": 7, "Account Executive": 7,
   "Administrator": 7, "Animator": 7, "Digital Marketing Executive": 7,
   "Associate Software Engineer": 8, "Associate QA Engineer": 8,
};

export function planStaffRoleAlignment(roles: { id: number; name: string; departmentId: number | null; hierarchyOrder: number | null }[], employees: { roleId: number | null; departmentId: number | null }[]) {
   return roles.flatMap(role => {
      const members = employees.filter(person => person.roleId === role.id);
      if (!members.length) return [];
      const departments = [...new Set(members.flatMap(person => person.departmentId === null ? [] : [person.departmentId]))];
      const departmentId = departments.length === 1 ? departments[0] : null;
      const hierarchyOrder = CURRENT_STAFF_ROLE_ORDER[role.name] ?? role.hierarchyOrder;
      return role.departmentId === departmentId && role.hierarchyOrder === hierarchyOrder ? [] : [{ id: role.id, name: role.name, before: { departmentId: role.departmentId, hierarchyOrder: role.hierarchyOrder }, after: { departmentId, hierarchyOrder } }];
   });
}
