import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: ["tests/unit/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
          exclude: ["tests/e2e/**", "tests/integration/**", "node_modules/**"],
          setupFiles: ["tests/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          testTimeout: 30_000,
          hookTimeout: 60_000,
          include: ["tests/integration/**/*.test.ts"],
          exclude: ["tests/e2e/**", "node_modules/**"],
        },
      },
    ],
  },
});
