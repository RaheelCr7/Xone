export interface OrganisationPerson {
   id: number; name: string; title: string; roleId: number | null; roleName: string; topLevel: boolean;
   departmentId: number | null; reportsToId: number | null;
   active: boolean; suspended: boolean; systemAdmin: boolean;
}
export interface OrganisationData {
   people: OrganisationPerson[];
   departments: { id: number; name: string; headId: number | null; headName: string | null; active: boolean }[];
   roles: { id: number; name: string; departmentId: number | null; topLevel: boolean; hierarchyOrder?: number | null }[];
   canEdit: boolean;
}
export interface OrganisationNode { person: OrganisationPerson; children: OrganisationNode[]; issues: string[] }

export function reportingDescendants(people: Pick<OrganisationPerson, "id" | "reportsToId">[], id: number): Set<number> {
   const result = new Set<number>([id]);
   const children = new Map<number, number[]>();
   for (const person of people) if (person.reportsToId !== null) children.set(person.reportsToId, [...(children.get(person.reportsToId) ?? []), person.id]);
   const queue = [id];
   for (let i = 0; i < queue.length; i++) for (const child of children.get(queue[i]) ?? []) if (!result.has(child)) { result.add(child); queue.push(child); }
   return result;
}

/** Includes inactive employees so a hidden reporting edge cannot be used to create a cycle. */
export function validateReportingParent(people: Pick<OrganisationPerson, "id" | "reportsToId">[], employeeId: number, managerId: number | null): void {
   if (managerId === null) return;
   const parents = new Map(people.map((p) => [p.id, p.reportsToId]));
   const seen = new Set<number>([employeeId]);
   let current: number | null = managerId;
   while (current !== null) {
      if (seen.has(current)) throw new Error("This reporting line would create a circular hierarchy. Choose a manager outside this person's team.");
      if (!parents.has(current)) throw new Error("The manager's reporting chain contains a missing person. Repair that chain first.");
      seen.add(current);
      current = parents.get(current) ?? null;
   }
}

/** Every person appears once; corrupt cycles are surfaced as roots rather than hiding a team. */
export function organisationForest(people: OrganisationPerson[]): OrganisationNode[] {
   const business = people.filter((person) => !person.systemAdmin);
   const byId = new Map(business.map((person) => [person.id, person]));
   const cyclic = new Set<number>();
   for (const person of business) {
      const path: number[] = [];
      const seen = new Map<number, number>();
      let current: number | null = person.id;
      while (current !== null && byId.has(current)) {
         if (seen.has(current)) { for (const id of path.slice(seen.get(current))) cyclic.add(id); break; }
         seen.set(current, path.length); path.push(current);
         current = byId.get(current)!.reportsToId;
      }
   }
   const nodes = new Map(business.map((person) => {
      const issues: string[] = [];
      if (!person.roleId) issues.push("Employee role missing");
      if (!person.departmentId) issues.push("Department missing");
      if (!person.topLevel && person.reportsToId === null) issues.push("Manager missing");
      if (person.topLevel && person.reportsToId !== null) issues.push("Top-level role has a manager");
      if (person.reportsToId !== null && !byId.has(person.reportsToId)) issues.push("Manager outside business hierarchy");
      if (cyclic.has(person.id)) issues.push("Circular reporting line");
      return [person.id, { person, children: [], issues } as OrganisationNode] as const;
   }));
   const roots: OrganisationNode[] = [];
   for (const person of business) {
      const node = nodes.get(person.id)!;
      const parent = person.reportsToId === null ? undefined : nodes.get(person.reportsToId);
      if (parent && !cyclic.has(person.id)) parent.children.push(node); else roots.push(node);
   }
   for (const node of nodes.values()) node.children.sort((a, b) => a.person.name.localeCompare(b.person.name));
   return roots.sort((a, b) => Number(b.person.topLevel) - Number(a.person.topLevel) || a.person.name.localeCompare(b.person.name));
}

/** Matching people plus their complete management chain, so filters preserve hierarchy context. */
export function hierarchyMatches(people: OrganisationPerson[], query: string, departmentId: string, includeInactive: boolean): { matches: Set<number>; visible: Set<number> } {
   const q = query.trim().toLowerCase();
   const matches = new Set(people.filter((p) => !p.systemAdmin && (includeInactive || p.active) && (!departmentId || String(p.departmentId) === departmentId) && (!q || `${p.name} ${p.title} ${p.roleName}`.toLowerCase().includes(q))).map((p) => p.id));
   const visible = new Set(matches);
   const parents = new Map(people.map((p) => [p.id, p.reportsToId]));
   for (const id of matches) {
      const seen = new Set<number>([id]);
      let parent = parents.get(id);
      while (parent != null && !seen.has(parent)) { seen.add(parent); visible.add(parent); parent = parents.get(parent); }
   }
   return { matches, visible };
}
