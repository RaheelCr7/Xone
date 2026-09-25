import { defineConfig } from "vitest/config";
import path from "path";

// Real-database scenarios. Run with:
//   XONE_DB_TEST_URL=mysql://user:pw@localhost:3306/xone_f2_dbtest npm run test:db
// The target database is TRUNCATED per scenario, so it must be a disposable xone_f2_*/xone_f3_*/xone_f4_* database.
export default defineConfig({
   resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
   test: {
      environment: "node",
      include: ["src/**/*.db.test.ts"],
      setupFiles: [path.resolve(import.meta.dirname, "./src/lib/dbTestSetup.ts")],
      fileParallelism: false,
      testTimeout: 60_000,
      hookTimeout: 60_000,
   },
});
