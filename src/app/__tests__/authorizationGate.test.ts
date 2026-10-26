import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaCalls } from "@/test/prismaMock";

// Every auth helper refuses, so each action must stop before it reads or writes anything.
const deny = async (): Promise<never> => { throw new Error("UNAUTHENTICATED"); };
vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(deny), requireCapability: vi.fn(deny), requireAnyCapability: vi.fn(deny), requireAdmin: vi.fn(deny),
   getCurrentUser: vi.fn(async () => null), hasCapability: vi.fn(() => false), isSuperAdmin: vi.fn(() => false), canViewStaffLevel: vi.fn(() => false),
   establishSession: vi.fn(deny), clearSession: vi.fn(async () => undefined), hashPassword: vi.fn(async () => "x"), verifyPassword: vi.fn(async () => false),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()), cookies: vi.fn(async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined })) }));

// Public by design: login/setup and logout. Everything else must be gated.
const PUBLIC = new Set(["../login/actions.ts", "../actions.ts"]);
const modules = { ...import.meta.glob<Record<string, unknown>>("../**/actions.ts"), ...import.meta.glob<Record<string, unknown>>("../**/boardActions.ts") };
const entries = Object.entries(modules).filter(([file]) => !PUBLIC.has(file));

describe("every server action is refused before it touches the database", () => {
   beforeEach(() => vi.clearAllMocks());

   it("covers the action modules under src/app", () => {
      expect(entries.length).toBeGreaterThanOrEqual(20);
   });

   for (const [file, load] of entries) {
      it(file.replace("../", "src/app/"), async () => {
         const mod = await load();
         const actions = Object.entries(mod).filter(([, value]) => typeof value === "function") as [string, (...args: unknown[]) => Promise<unknown>][];
         expect(actions.length).toBeGreaterThan(0);
         for (const [name, action] of actions) {
            const args = action.length >= 2 ? [null, new FormData()] : [new FormData()];
            await expect(action(...args), `${name} must refuse an unauthenticated caller`).rejects.toThrow("UNAUTHENTICATED");
            expect(prismaCalls(), `${name} touched the database before authorisation`).toEqual([]);
         }
      });
   }
});
