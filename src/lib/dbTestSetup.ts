import { vi } from "vitest";
// Setup for real-database tests only (vitest.db.config.mts). Refuses any database that is not disposable.
vi.mock("server-only", () => ({}));

const url = process.env.XONE_DB_TEST_URL ?? "";
if (!/\/xone_f[234]_[A-Za-z0-9_]+(\?|$)/.test(url)) {
   throw new Error("Real-database tests need XONE_DB_TEST_URL pointing at a disposable xone_f2_*/xone_f3_*/xone_f4_* database (it is truncated).");
}
process.env.DATABASE_URL = url;
process.env.SESSION_SECRET = "f2-db-test-secret";
