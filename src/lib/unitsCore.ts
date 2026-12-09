interface UnitPerson {
   id: number;
   fullName: string;
   departmentId: number | null;
}

export interface UnitAssignment {
   userId: number;
   projectId: number;
   allocation: number;
}

export interface UnitStats {
   unitId: number;
   people: number;
   allocatedPeople: number;
   allocatedPercent: number;
   bench: number;
   departmentCount: number;
   projectCount: number;
}

interface Input {
   unitIds: number[];
   departmentUnit: Map<number, number | null>;
   projectUnit: Map<number, number | null>;
   people: UnitPerson[];
   assignments: UnitAssignment[];
   /** Units whose people are expected to be on a project. Others never report bench. Omit to count bench everywhere. */
   projectUnitIds?: ReadonlySet<number>;
}

/**
 * People in a unit = people whose department is in the unit, plus anyone assigned to one of its projects.
 * Allocated % = average allocation on the unit's projects across those people. Bench = people homed in the unit
 * with no active assignment anywhere.
 */
export function buildUnitStats({ unitIds, departmentUnit, projectUnit, people, assignments, projectUnitIds }: Input): Map<number, UnitStats> {
   const stats = new Map<number, UnitStats>();
   const assignedAnywhere = new Set(assignments.map((a) => a.userId));
   for (const unitId of unitIds) {
      const members = new Set<number>();
      const allocatedMembers = new Set<number>();
      let allocated = 0;
      for (const person of people) {
         if (person.departmentId !== null && departmentUnit.get(person.departmentId) === unitId) members.add(person.id);
      }
      for (const assignment of assignments) {
         if (projectUnit.get(assignment.projectId) !== unitId) continue;
         members.add(assignment.userId);
         if (assignment.allocation > 0) allocatedMembers.add(assignment.userId);
         allocated += assignment.allocation;
      }
      const home = people.filter((p) => p.departmentId !== null && departmentUnit.get(p.departmentId) === unitId);
      stats.set(unitId, {
         unitId,
         people: members.size,
         allocatedPeople: allocatedMembers.size,
         allocatedPercent: members.size === 0 ? 0 : Math.round(allocated / members.size),
         bench: projectUnitIds && !projectUnitIds.has(unitId) ? 0 : home.filter((p) => !assignedAnywhere.has(p.id)).length,
         departmentCount: [...departmentUnit.values()].filter((u) => u === unitId).length,
         projectCount: [...projectUnit.values()].filter((u) => u === unitId).length,
      });
   }
   return stats;
}

/** Units a person works in, with their share per unit, e.g. [{ unitId: 1, allocation: 60 }, { unitId: 4, allocation: 40 }]. */
export function unitSplitsFor(userId: number, projectUnit: Map<number, number | null>, assignments: UnitAssignment[]): { unitId: number; allocation: number }[] {
   const byUnit = new Map<number, number>();
   for (const assignment of assignments) {
      if (assignment.userId !== userId) continue;
      const unitId = projectUnit.get(assignment.projectId);
      if (unitId === null || unitId === undefined) continue;
      byUnit.set(unitId, (byUnit.get(unitId) ?? 0) + assignment.allocation);
   }
   return [...byUnit.entries()].map(([unitId, allocation]) => ({ unitId, allocation })).sort((a, b) => b.allocation - a.allocation);
}
