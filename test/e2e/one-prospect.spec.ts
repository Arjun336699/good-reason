import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import {
  button,
  expectNoSidewaysScroll,
  heading,
  start,
  test,
} from "./helpers";

test("a name becomes a draft, and the rep has the last word", async ({
  page,
}) => {
  await start(page, "Dana Whitlock", "Corvane Foods");
  await expect(heading(page, "Dana Whitlock")).toBeVisible();
  await expect(button(page, "Approve")).toBeEnabled();
  await expect(page.getByText("nine thousand invoices").first()).toBeVisible();
  const google = page.getByRole("region", { name: "More on Google" });
  await expect(google.locator("iframe").first()).toBeVisible();
  await expectNoSidewaysScroll(page);

  await button(page, "Approve").click();
  await expect(page.getByText("Nothing has been sent.")).toBeVisible();
  const mail = page.getByRole("link", { name: "Open in your mail app" });
  await expect(mail).toHaveAttribute("href", /^mailto:.*subject=nine/);

  await page.getByRole("link", { name: "Desk" }).first().click();
  await expect(heading(page, "Finished")).toBeVisible();
  await expect(page.getByText("as written", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: /Approved drafts/ }).click();
  const file = await readFile(await (await download).path(), "utf8");
  expect(file).toContain("Dana Whitlock,Chief Financial Officer,Corvane Foods");
});

test("a rep can change the draft, or ask for another one", async ({ page }) => {
  await start(page, "Dana Whitlock", "Corvane Foods");
  await button(page, "Edit").click();
  const body = page.getByLabel("The email");
  await body.fill(`${await body.inputValue()} I would love to know?`);
  await button(page, "Save and check it again").click();
  await expect(
    page.getByText("There is more than one question."),
  ).toBeVisible();

  await button(page, "Ask for a change").click();
  await button(page, "Shorter").click();
  await expect(button(page, "Older version")).toBeEnabled();
  await expect(button(page, "Approve")).toBeEnabled();
});

test("someone who moved: write to them there, or to their successor", async ({
  page,
}) => {
  await start(page, "Marcus Oyelaran", "Brightline Rail", "VP Finance");
  await expect(heading(page, "Marcus Oyelaran has left")).toBeVisible();
  await button(page, "Write to Marcus Oyelaran about the new job").click();
  await expect(button(page, "Approve")).toBeEnabled();
  await expect(page.getByText("Tessel Health").first()).toBeVisible();
});

test("several people share the name: it asks", async ({ page }) => {
  await start(page, "John Murphy", "", "CFO");
  await expect(heading(page, "3 people fit the name")).toBeVisible();
  await expect(button(page, "Approve")).toHaveCount(0);
  await button(page, "Drop this one").click();
  await expect(heading(page, "Dropped by you")).toBeVisible();
});

test("bad news: the draft avoids it, and approving takes a second look", async ({
  page,
}) => {
  await start(page, "Priyanka Raman", "Northgate Retail", "COO");
  await expect(page.getByText("Handle with care")).toBeVisible();
  await expect(button(page, "Approve")).toBeDisabled();
  await page.getByLabel("I've read it that way").check();
  await button(page, "Approve").click();
  await expect(page.getByText("Nothing has been sent.")).toBeVisible();
});

test("nothing worth saying: no draft, and a day to look again", async ({
  page,
}) => {
  await start(page, "Elise Fontaine", "Aldous Paper");
  await expect(heading(page, "No good reason to write to Elise")).toBeVisible();
  await expect(page.getByText(/comes back to your desk on/)).toBeVisible();
  await button(page, "Look again now").click();
  await expect(heading(page, "No good reason to write to Elise")).toBeVisible();
});

test("someone who asked us not to write: it stops at once", async ({
  page,
}) => {
  await start(page, "Tomas Reyes", "Halden Freight");
  await expect(
    heading(page, "Tomas Reyes asked us not to write"),
  ).toBeVisible();
  await expect(button(page, "Carry on anyway")).toHaveCount(0);
});
