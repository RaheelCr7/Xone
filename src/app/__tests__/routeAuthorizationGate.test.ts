import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaCalls } from "@/test/prismaMock";

const deny = async (): Promise<never> => { throw new Error("UNAUTHENTICATED"); };
vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(deny), requireCapability: vi.fn(deny), requireAnyCapability: vi.fn(deny), requireAdmin: vi.fn(deny),
   getCurrentUser: vi.fn(async () => null), hasCapability: vi.fn(() => false), isSuperAdmin: vi.fn(() => false), canViewStaffLevel: vi.fn(() => false),
   establishSession: vi.fn(deny), clearSession: vi.fn(async () => undefined), hashPassword: vi.fn(async () => "x"), verifyPassword: vi.fn(async () => false),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()), cookies: vi.fn(async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined })) }));

// Covered by their own tests with their own rules: health (public), cron (shared secret), logout (same-origin check).
const EXEMPT = ["../api/health/route.ts", "../api/cron/reminders/route.ts", "../api/cron/digest/route.ts", "../api/cron/process-releases/route.ts", "../api/logout/route.ts"];
const modules = import.meta.glob<Record<string, unknown>>("../**/route.ts");
const entries = Object.entries(modules).filter(([file]) => !EXEMPT.includes(file));

describe("every protected route refuses an unauthenticated caller before touching the database", () => {
   beforeEach(() => vi.clearAllMocks());

   it("covers the route modules under src/app", () => {
      expect(entries.length).toBeGreaterThanOrEqual(8);
   });

   for (const [file, load] of entries) {
      it(file.replace("../", "src/app/"), async () => {
         const mod = await load();
         const handlers = ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((method) => typeof mod[method] === "function");
         expect(handlers.length).toBeGreaterThan(0);
         for (const method of handlers) {
            const handler = mod[method] as (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
            const request = new Request("http://127.0.0.1:3000/x", { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" });
            const outcome = await handler(request, { params: Promise.resolve({ userId: "1", postId: "1" }) }).then((response) => ({ status: response.status }), (error: Error) => ({ error: error.message }));
            expect("error" in outcome ? outcome.error === "UNAUTHENTICATED" : outcome.status >= 400, `${method} ${file} let an unauthenticated caller through: ${JSON.stringify(outcome)}`).toBe(true);
            expect(prismaCalls(), `${method} ${file} touched the database before authorisation`).toEqual([]);
         }
      });
   }
});
