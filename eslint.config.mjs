import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const LOCAL_MIDNIGHT = {
  selector: "CallExpression[callee.property.name='setHours'][arguments.length=4]",
  message: "Use localDayStart() or utcDayStart() from @/lib/dates so the choice of 'today' is explicit.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
  ]),
  {
    files: ["src/**/*.{ts,tsx}"],
    // Tests build fixture dates however they like.
    ignores: ["**/*.test.ts", "**/__tests__/**"],
    rules: { "no-restricted-syntax": ["error", LOCAL_MIDNIGHT] },
  },
  {
    // Pages, actions and routes read resource data through the Resource module (src/lib/resource/public.ts or a
    // service in src/lib), never from its tables directly. See docs/architecture/XONE_MODULE_BOUNDARIES.md.
    files: ["src/app/**/*.{ts,tsx}"],
    // The Resource module's own screens and actions may read their tables.
    ignores: ["src/app/resources/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        LOCAL_MIDNIGHT,
        {
          selector: "MemberExpression[object.name='prisma'][property.name='projectResourceAssignment']",
          message: "Do not query ProjectResourceAssignment from the app layer; add or use a function in src/lib (Resource module).",
        },
      ],
    },
  },
]);

export default eslintConfig;
