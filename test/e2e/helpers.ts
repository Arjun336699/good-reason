import { expect, type Page } from "@playwright/test";

/** Fills in the form and waits for the run page to open. */
export async function start(
  page: Page,
  name: string,
  company = "",
  role = "",
): Promise<void> {
  await page.goto("/");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Company", { exact: true }).fill(company);
  await page.getByLabel(/^Role/).fill(role);
  await page.getByRole("button", { name: "Find a good reason" }).click();
  await page.waitForURL(/\/runs\//);
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name });

/** Nothing may stick out to the side, least of all on a phone. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const [content, screen] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(content).toBeLessThanOrEqual(screen);
}
