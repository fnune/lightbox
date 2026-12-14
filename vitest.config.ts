import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        "src/server/main.ts",
        "src/server/open-library.ts",
        "src/server/server.ts",
        "src/desktop/main.ts",
        "src/web/api.ts",
      ],
      thresholds: { lines: 85, statements: 85, functions: 82, branches: 78 },
      reporter: ["text-summary", "html"],
      reportsDirectory: "coverage",
    },
  },
});
