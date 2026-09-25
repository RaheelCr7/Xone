// Pure fail-closed guard for the supervised PRODUCTION data-load mode of the allocation import.
// No Prisma / fs / server-only imports: the script gathers the facts, this decides. Every condition is required.
import { isValidTimezone } from "@/lib/timezone";

export const DRY_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const BACKUP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface DryRunEvidence {
   mode?: string;
   database?: string;
   effectiveDate?: string;
   sourceSha256?: string;
   generatedAt?: string;
   productionMode?: boolean;
   counts?: Record<string, number>;
}

export interface ProductionLoadFacts {
   env: Record<string, string | undefined>;
   database: string;
   host: string;
   effectiveDate: string;
   sourceSha256: string;
   /** SHA-256 of the backup file the operator pointed at, or null when it does not exist / is empty. */
   backupSha256: string | null;
   backupModifiedAt: Date | null;
   dryRun: DryRunEvidence | null;
   now: Date;
   activeTopOfHierarchyUsers: number;
   totalUsers: number;
   migrationsComplete: boolean;
}

export interface GuardResult { ok: boolean; failures: string[] }

export const operatorConfirmationPhrase = (database: string, effectiveDate: string): string => `LOAD ${database} ${effectiveDate}`;

export function evaluateProductionLoadGuard(facts: ProductionLoadFacts, options: { requireDryRunEvidence: boolean }): GuardResult {
   const failures: string[] = [];
   const { env } = facts;
   if (env.XONE_PRODUCTION_DATA_LOAD !== "true") failures.push("XONE_PRODUCTION_DATA_LOAD=true is required.");
   if (!env.XONE_EXPECTED_DB) failures.push("XONE_EXPECTED_DB (the exact database name) is required.");
   else if (env.XONE_EXPECTED_DB !== facts.database) failures.push(`XONE_EXPECTED_DB (${env.XONE_EXPECTED_DB}) does not match the connected database (${facts.database}).`);
   if (!env.APP_TIMEZONE || !isValidTimezone(env.APP_TIMEZONE)) failures.push("APP_TIMEZONE must be set to a valid IANA timezone (the organization's approved timezone).");
   if (!env.XONE_SOURCE_SHA256) failures.push("XONE_SOURCE_SHA256 (checksum of the approved source file) is required.");
   else if (env.XONE_SOURCE_SHA256.toLowerCase() !== facts.sourceSha256) failures.push("The source file checksum does not match XONE_SOURCE_SHA256; the source changed after it was approved.");
   if (!facts.migrationsComplete) failures.push("Prisma migration history is not complete and clean.");
   if (facts.totalUsers === 0) failures.push("The target has no users: the master data must be in place before allocation loading.");
   if (facts.activeTopOfHierarchyUsers !== 1) failures.push(`Exactly one active Head of Delivery is required; found ${facts.activeTopOfHierarchyUsers}.`);

   if (options.requireDryRunEvidence) {
      if (env.XONE_BACKUP_ATTESTED !== "true") failures.push("XONE_BACKUP_ATTESTED=true is required (a verified backup must exist).");
      if (!env.XONE_BACKUP_FILE || !env.XONE_BACKUP_SHA256) failures.push("XONE_BACKUP_FILE and XONE_BACKUP_SHA256 are required.");
      else if (facts.backupSha256 === null) failures.push("The backup file is missing or empty.");
      else if (facts.backupSha256 !== env.XONE_BACKUP_SHA256.toLowerCase()) failures.push("The backup file checksum does not match XONE_BACKUP_SHA256.");
      else if (!facts.backupModifiedAt || facts.now.getTime() - facts.backupModifiedAt.getTime() > BACKUP_MAX_AGE_MS) failures.push("The backup is older than 24 hours; take a fresh backup inside the change window.");
      if (env.XONE_OPERATOR_CONFIRM !== operatorConfirmationPhrase(facts.database, facts.effectiveDate)) failures.push(`XONE_OPERATOR_CONFIRM must be exactly "${operatorConfirmationPhrase(facts.database, facts.effectiveDate)}".`);
      const dry = facts.dryRun;
      if (!dry) failures.push("XONE_DRYRUN_REPORT (a successful dry run for this database and source) is required.");
      else {
         if (dry.mode !== "DRY_RUN" || dry.productionMode !== true) failures.push("The dry-run report is not a production-mode DRY_RUN report.");
         if (dry.database !== facts.database) failures.push("The dry-run report is for a different database.");
         if (dry.sourceSha256 !== facts.sourceSha256) failures.push("The dry-run report was produced from a different source file.");
         if (dry.effectiveDate !== facts.effectiveDate) failures.push("The dry-run report used a different effective date.");
         const generated = dry.generatedAt ? Date.parse(dry.generatedAt) : NaN;
         if (!Number.isFinite(generated) || facts.now.getTime() - generated > DRY_RUN_MAX_AGE_MS) failures.push("The dry-run report is older than 24 hours or has no timestamp; rerun it inside the change window.");
         if ((dry.counts?.FAILED ?? 0) > 0) failures.push("The dry run reported FAILED outcomes; fix them first.");
      }
   }
   return { ok: failures.length === 0, failures };
}
