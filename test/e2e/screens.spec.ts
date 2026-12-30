import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import {
  button,
  expectNoSidewaysScroll,
  heading,
  start,
  test,
} from "./helpers";

/** Every kind of screen, checked for accessibility and for anything that sticks out. */
async function check(page: Page): Promise<void> {
  // Colours are measured once everything has faded in.
  await page.waitForTimeout(700);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      where: nodes.map((node) => node.target.join(" ")),
    })),
  ).toEqual([]);
  await expectNoSidewaysScroll(page);
}

test("an empty desk, and one with a list", async ({ page }) => {
  await page.goto("/");
  await expect(heading(page, "From a name to a draft")).toBeVisible();
  await check(page);
  await start(page, "Dana Whitlock", "Corvane Foods");
  await button(page, "Approve").click();
  await start(page, "John Murphy", "", "CFO");
  await expect(heading(page, "3 people fit")).toBeVisible();
  await page.goto("/");
  await expect(heading(page, "1 waiting for you")).toBeVisible();
  await button(page, "Paste a list instead").click();
  await check(page);
});

const RUNS: [string, string, string, string][] = [
  ["a draft", "Dana Whitlock", "Corvane Foods", "Dana Whitlock"],
  ["a question", "Marcus Oyelaran", "Brightline Rail", "has left"],
  ["bad news", "Priyanka Raman", "Northgate Retail", "Priyanka Raman"],
  ["no draft", "Elise Fontaine", "Aldous Paper", "No good reason"],
  ["a stop", "Tomas Reyes", "Halden Freight", "asked us not to write"],
  ["a page that talks to AI", "Owen Baptiste", "Fernhill Energy", "Owen"],
];
for (const [what, name, company, title] of RUNS) {
  test(`a run with ${what}`, async ({ page }) => {
    await start(page, name, company);
    await expect(heading(page, title).first()).toBeVisible();
    await expect(page.getByText(/^Took /)).toBeVisible();
    await page.getByText("Who did what, and when").click();
    await expect(page.getByText(`Asked for ${name}`)).toBeVisible();
    await check(page);
  });
}

test("the playbook, to read and to edit", async ({ page }) => {
  await page.goto("/playbook");
  await expect(heading(page, "Our records")).toBeVisible();
  await check(page);
  for (const part of [
    "Who we are",
    "Problems we solve",
    "What we can prove",
    "How we sound",
  ]) {
    await button(page, `Edit: ${part}`).click();
  }
  await button(page, "Add someone").click();
  await check(page);
});

test("how it works", async ({ page }) => {
  await page.goto("/how-it-works");
  await expect(heading(page, "What it won't do")).toBeVisible();
  await check(page);
});
