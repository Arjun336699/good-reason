import { defineConfig, devices } from "@playwright/test";

/**
 * Clicks through the built app. Claude is played by test/fake-claude, so these tests cost
 * nothing and always see the same news. Run `npm run build` first.
 */
const APP = "http://localhost:3210";
const CLAUDE = "http://localhost:4210";

export default defineConfig({
  testDir: "test/e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: APP,
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    {
      name: "phone",
      use: { ...devices["Pixel 7"] },
      testMatch: ["one-prospect.spec.ts", "screens.spec.ts"],
    },
  ],
  webServer: [
    {
      command: "node test/fake-claude/server.ts",
      port: 4210,
      env: { FAKE_PORT: "4210", FAKE_DELAY_MS: "20" },
    },
    {
      command: "npx next start -p 3210",
      url: APP,
      env: {
        ANTHROPIC_API_KEY: "test-key",
        ANTHROPIC_BASE_URL: CLAUDE,
        DAILY_BUDGET_USD: "1000",
        LOCAL_DATABASE_DIR: "memory://",
        DATABASE_URL: "",
      },
    },
  ],
});
