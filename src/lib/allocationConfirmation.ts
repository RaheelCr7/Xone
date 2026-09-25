import { createHmac, timingSafeEqual } from "node:crypto";

export type AllocationConfirmationKind = "CREATE" | "UPDATE" | "MOVE";

export interface AllocationConfirmationPayload {
   kind: AllocationConfirmationKind;
   actorId: number | null;
   subjectId: number;
   input: string;
   maximumAllocation: number;
   expiresAt: number;
}

const TOKEN_LIFETIME_MS = 10 * 60 * 1000;

function signingKey(): string {
   const secret = process.env.SESSION_SECRET;
   if (!secret) throw new Error("SESSION_SECRET is not set");
   return `xone-allocation-confirmation:${secret}`;
}

function signature(body: string): Buffer {
   return createHmac("sha256", signingKey()).update(body).digest();
}

export function issueAllocationConfirmation(
   data: Omit<AllocationConfirmationPayload, "expiresAt">,
): string {
   if (!Number.isFinite(data.maximumAllocation) || data.maximumAllocation <= 100) {
      throw new Error("Only over-allocations require confirmation.");
   }
   const payload: AllocationConfirmationPayload = { ...data, expiresAt: Date.now() + TOKEN_LIFETIME_MS };
   const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
   return `${body}.${signature(body).toString("base64url")}`;
}

export function readAllocationConfirmation(token: string | undefined): AllocationConfirmationPayload | null {
   if (!token || token.length > 16_000) return null;
   const parts = token.split(".");
   if (parts.length !== 2) return null;
   try {
      const actual = Buffer.from(parts[1], "base64url");
      const expected = signature(parts[0]);
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
      const payload: unknown = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
      if (!payload || typeof payload !== "object") return null;
      const value = payload as Partial<AllocationConfirmationPayload>;
      if ((value.kind !== "CREATE" && value.kind !== "UPDATE" && value.kind !== "MOVE")
         || (value.actorId !== null && !Number.isSafeInteger(value.actorId))
         || !Number.isSafeInteger(value.subjectId)
         || typeof value.input !== "string"
         || !Number.isFinite(value.maximumAllocation) || value.maximumAllocation! <= 100
         || !Number.isSafeInteger(value.expiresAt)
         || value.expiresAt! < Date.now()) return null;
      return value as AllocationConfirmationPayload;
   } catch {
      return null;
   }
}

export function approvedAllocationMaximum(
   token: string | undefined,
   expected: Pick<AllocationConfirmationPayload, "kind" | "actorId" | "subjectId" | "input">,
): number | null {
   const payload = readAllocationConfirmation(token);
   return payload
      && payload.kind === expected.kind
      && payload.actorId === expected.actorId
      && payload.subjectId === expected.subjectId
      && payload.input === expected.input
      ? payload.maximumAllocation
      : null;
}
