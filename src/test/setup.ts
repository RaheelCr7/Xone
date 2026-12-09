// Vitest setup for the unit suite (vitest.config.mts). The database suite uses src/lib/dbTestSetup.ts instead.
import { beforeEach, vi } from "vitest";
import { clearPrismaCalls, createPrismaMock } from "./prismaMock";

// Legacy scoring tests run with the optional module enabled. Dedicated feature-off tests override this flag.
vi.stubEnv("NEXT_PUBLIC_SCORING_ENABLED", "true");

vi.mock("server-only", () => ({}));

// Every unit test sees a Prisma client whose models and methods are all vi.fn()s; see src/test/prismaMock.ts.
vi.mock("@/lib/prisma", () => ({ prisma: createPrismaMock() }));

beforeEach(() => {
  clearPrismaCalls();
});
