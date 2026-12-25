import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js provides this guard. In tests there is no browser bundle to protect.
      "server-only": fileURLToPath(new URL("./test/empty.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/unit/**/*.test.ts", "test/engine/**/*.test.ts"],
    env: {
      LOCAL_DATABASE_DIR: "memory://",
      ANTHROPIC_API_KEY: "test-key",
      DAILY_BUDGET_USD: "1000",
    },
  },
});
