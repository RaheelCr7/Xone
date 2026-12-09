/** Shared Prisma `select` shapes, so the same small projections are written once. */

/** A person as a reference: enough to show a name and link to them. */
export const userRef = { id: true, fullName: true } as const;
export const personRoleRef = { ...userRef, jobTitle: true, role: { select: { name: true } } } as const;
