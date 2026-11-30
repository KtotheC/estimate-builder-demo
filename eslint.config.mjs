import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "apps/**",
    "dist/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Design-reference wireframes (see CLAUDE.md), not app source — don't lint.
    "design_handoff/**",
  ]),
]);

export default eslintConfig;
