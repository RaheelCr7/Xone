// Pure classification of the authoritative allocation source against the target's users (no fuzzy matching, ever).
export type SourceClass = "MATCHED" | "NEW_USER_REQUIRED" | "DATA_REQUIRED" | "UNRESOLVED" | "EXIT_PATH" | "TO_BE_ALLOCATED" | "RESIGNED" | "MANUAL_SPLIT_REQUIRED";

export const ONBOARDING_REQUIRED_FIELDS = ["username", "fullName", "email", "staffRole", "reportsTo", "department"] as const;
export type OnboardingRecord = Partial<Record<(typeof ONBOARDING_REQUIRED_FIELDS)[number], string>>;

export interface SourceRow { employeeId: string; migrationAction: string }
export interface TargetUser { username: string; isActive: boolean; isSuspended: boolean }

export interface Classified { employeeId: string; classification: SourceClass; identity: "MATCHED" | "NEW_USER_REQUIRED" | "DATA_REQUIRED" | "UNRESOLVED"; action: string; missingFields?: string[]; note: string }

export function classifySourceEmployees(input: {
   rows: SourceRow[];
   /** employeeId -> username, the operator-verified mapping. */
   identityMap: Record<string, string>;
   usersByUsername: Map<string, TargetUser>;
   onboarding?: Record<string, OnboardingRecord>;
}): Classified[] {
   const byEmployee = new Map<string, SourceRow[]>();
   for (const row of input.rows) byEmployee.set(row.employeeId, [...(byEmployee.get(row.employeeId) ?? []), row]);
   const usernameOwners = new Map<string, string[]>();
   for (const [employeeId, username] of Object.entries(input.identityMap)) usernameOwners.set(username.toLowerCase(), [...(usernameOwners.get(username.toLowerCase()) ?? []), employeeId]);

   const result: Classified[] = [];
   for (const [employeeId, rows] of byEmployee) {
      const actions = rows.map((row) => row.migrationAction);
      const action = actions.includes("MANUAL_SPLIT_REQUIRED") ? "MANUAL_SPLIT_REQUIRED" : actions[0];
      const username = input.identityMap[employeeId];
      const base = { employeeId, action };
      if (!username) {
         const record = input.onboarding?.[employeeId];
         const missing = ONBOARDING_REQUIRED_FIELDS.filter((field) => !record?.[field]?.trim());
         if (missing.length > 0) result.push({ ...base, classification: "DATA_REQUIRED", identity: "DATA_REQUIRED", missingFields: [...missing], note: "No identity mapping and the onboarding data is incomplete; this person's import is stopped. Nothing is invented." });
         else result.push({ ...base, classification: "NEW_USER_REQUIRED", identity: "NEW_USER_REQUIRED", note: "Onboarding data is complete: an administrator creates the account, then adds the mapping." });
         continue;
      }
      const user = input.usersByUsername.get(username.toLowerCase());
      if ((usernameOwners.get(username.toLowerCase())?.length ?? 0) > 1) { result.push({ ...base, classification: "UNRESOLVED", identity: "UNRESOLVED", note: "The same username is mapped to more than one employee ID." }); continue; }
      if (!user) { result.push({ ...base, classification: "UNRESOLVED", identity: "UNRESOLVED", note: "Mapped username does not exist in the target." }); continue; }
      if (!user.isActive || user.isSuspended) { result.push({ ...base, classification: "UNRESOLVED", identity: "UNRESOLVED", note: "Mapped user is inactive or suspended." }); continue; }
      const special: Record<string, SourceClass> = { EXIT_PATH: "EXIT_PATH", TO_BE_ALLOCATED: "TO_BE_ALLOCATED", RESIGNED_NO_ASSIGNMENT: "RESIGNED", MANUAL_SPLIT_REQUIRED: "MANUAL_SPLIT_REQUIRED" };
      result.push({ ...base, classification: special[action] ?? "MATCHED", identity: "MATCHED", note: special[action] ? "Matched; no assignment is created for this action." : "Matched." });
   }
   return result;
}

export const summarizeClasses = (rows: Classified[]): Record<SourceClass, number> => {
   const counts: Record<SourceClass, number> = { MATCHED: 0, NEW_USER_REQUIRED: 0, DATA_REQUIRED: 0, UNRESOLVED: 0, EXIT_PATH: 0, TO_BE_ALLOCATED: 0, RESIGNED: 0, MANUAL_SPLIT_REQUIRED: 0 };
   for (const row of rows) counts[row.classification]++;
   return counts;
};
