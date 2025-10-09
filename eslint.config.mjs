// @ts-check
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import boundaries from "eslint-plugin-boundaries";

export default tseslint.config(
  // Ignore patterns
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "coverage/**",
      "*.config.js",
      "*.config.ts",
      "*.config.mjs",
      "bun.lockb",
      "index.ts",
      "test-yaml-debug.ts",
    ],
  },

  // Base ESLint recommended rules
  eslint.configs.recommended,

  // TypeScript recommended + strict + stylistic
  ...tseslint.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,

  // Global settings for all files
  {
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: "./tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Architecture boundaries plugin
  {
    plugins: {
      boundaries,
    },
    settings: {
      "import/resolver": {
        typescript: {
          alwaysTryTypes: true,
          project: "./tsconfig.json",
        },
      },
      "boundaries/elements": [
        {
          type: "domain",
          pattern: "src/domain/**/*",
          mode: "folder",
        },
        {
          type: "application",
          pattern: "src/application/**/*",
          mode: "folder",
        },
        {
          type: "infrastructure",
          pattern: "src/infrastructure/**/*",
          mode: "folder",
        },
        {
          type: "shared",
          pattern: "src/shared/**/*",
          mode: "folder",
        },
      ],
    },
    rules: {
      // Architecture boundary enforcement
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          message:
            "❌ Architecture violation: ${file.type} cannot import ${dependency.type}",
          rules: [
            // Domain (🟢) - Pure business logic, NO dependencies on other layers
            {
              from: ["domain"],
              disallow: ["application", "infrastructure", "shared"],
              message:
                "❌ DOMAIN LAYER VIOLATION: Domain (🟢) must be pure with ZERO dependencies. Found import from ${dependency.type}. Move shared code to domain if needed.",
            },

            // Application (🟡) - Can only depend on Domain
            {
              from: ["application"],
              allow: ["domain"],
              disallow: ["infrastructure", "shared"],
              message:
                "❌ APPLICATION LAYER VIOLATION: Application (🟡) can only import from Domain (🟢). Found import from ${dependency.type}. Move shared code to domain or use dependency injection.",
            },

            // Infrastructure (🔴) - Can depend on Application + Domain + itself
            {
              from: ["infrastructure"],
              allow: ["domain", "application", "shared", "infrastructure"],
              message:
                "✅ Infrastructure (🔴) can import from Domain, Application, Shared, and other Infrastructure",
            },

            // Shared - Can be imported by all layers
            {
              from: ["shared"],
              allow: ["domain"],
              disallow: ["application", "infrastructure"],
              message:
                "❌ SHARED LAYER VIOLATION: Shared utilities should only import from Domain (🟢) or be pure. Found import from ${dependency.type}.",
            },
          ],
        },
      ],

      // TypeScript strict rules
      "@typescript-eslint/explicit-function-return-type": [
        "error",
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
        },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
        },
      ],

      // Code quality rules
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "prefer-const": "error",
      "no-var": "error",
    },
  },

  // Test files - relaxed rules and no type checking
  {
    files: ["tests/**/*.ts", "**/*.test.ts", "**/*.spec.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: null, // Disable TypeScript project for test files
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "boundaries/element-types": "off",
      "no-console": "off",
      "@typescript-eslint/explicit-function-return-type": "off",
    },
  },
);
