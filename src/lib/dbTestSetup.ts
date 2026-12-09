import { vi } from "vitest";
// Setup for real-database tests only (vitest.db.config.mts). Refuses any database that is not disposable.
vi.mock("server-only", () => ({}));
// Exercise retained scoring workflows independently of the production feature switch.
vi.stubEnv("NEXT_PUBLIC_SCORING_ENABLED", "true");

const url = process.env.XONE_DB_TEST_URL ?? "";
if (!/\/xone_(f[234]_[A-Za-z0-9_]+|org_hierarchy_verify)(\?|$)/.test(url)) {
   throw new Error("Real-database tests need XONE_DB_TEST_URL pointing at a disposable xone_f2_*/xone_f3_*/xone_f4_*/xone_org_hierarchy_verify database (it is truncated).");
}
process.env.DATABASE_URL = url;
process.env.SESSION_SECRET = "f2-db-test-secret";
// Leave tests use dates relative to "today"; count every weekday as working so they do not depend on the day they run.
process.env.WORKING_DAYS = "1,2,3,4,5,6,7";
