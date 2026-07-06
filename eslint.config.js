import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import globals from "globals";

// ESLint 9 flat config. Restores `npm run lint`, which was broken because the
// project shipped no eslint.config.* (ESLint 9 no longer reads .eslintrc).
export default tseslint.config(
  { ignores: ["dist/**", "coverage/**", "node_modules/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      // The codebase deliberately uses `any` at the node-quickbooks boundary
      // (untyped callback library). Treat it as allowed rather than a wall of
      // errors, so lint surfaces real problems instead of noise.
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Ambient type-declaration shims describe an external module's surface.
    files: ["src/types/**/*.d.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "no-unused-vars": "off",
    },
  },
  prettier
);
