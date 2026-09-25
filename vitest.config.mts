import { configDefaults, defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
   resolve: {
      alias: {
         "@": path.resolve(import.meta.dirname, "./src"),
      },
   },
   test: {
      environment: "node",
      include: ["src/**/*.test.ts"],
      // Real-database scenarios run separately: npm run test:db (needs a disposable xone_f2_* database).
      exclude: [...configDefaults.exclude, "**/*.db.test.ts"],
      setupFiles: [path.resolve(import.meta.dirname, "./src/lib/ai/__tests__/setup.ts")],
   },
});
