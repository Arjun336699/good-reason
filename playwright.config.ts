import { defineConfig, devices } from "@playwright/test";

/**
 * Clicks through the built app. Gemini is played by test/fake-gemini, so these tests cost
 * nothing and always see the same news. Run `npm run build` first.
 */
const PORT = Number(process.env.E2E_PORT ?? 3210);
const GEMINI_PORT = PORT + 1000;
const APP = `http://localhost:${PORT}`;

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
      command: "node test/fake-gemini/server.ts",
      port: GEMINI_PORT,
      env: { FAKE_PORT: String(GEMINI_PORT), FAKE_DELAY_MS: "20" },
    },
    {
      command: `npx next start -p ${PORT}`,
      url: APP,
      env: {
        GEMINI_API_KEY: "test-key",
        GOOGLE_GEMINI_BASE_URL: `http://localhost:${GEMINI_PORT}`,
        DAILY_BUDGET_USD: "1000",
        LOCAL_DATABASE_DIR: "memory://",
        DATABASE_URL: "",
      },
    },
  ],
});
