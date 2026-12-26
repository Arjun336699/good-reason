import { expect, test } from "@playwright/test";
import { button, heading, start } from "./helpers";

test("a pasted list is worked through, with doubles and gaps left out", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Paste a list instead").click();
  await page
    .getByLabel(/^Your list/)
    .fill(
      [
        "Company,Name,Title",
        "Corvane Foods,Dana Whitlock,CFO",
        "Aldous Paper,Elise Fontaine,Finance Director",
        "Halden Freight,Tomas Reyes,",
        "Corvane Foods,dana whitlock,CFO",
        "Nobody Ltd,,CEO",
      ].join("\n"),
    );
  await expect(page.getByText("row 6, which has no name")).toBeVisible();
  await expect(page.getByText("Left out 1 double.")).toBeVisible();
  await button(page, "Look into 3 prospects").click();

  await expect(heading(page, "1 waiting for you")).toBeVisible();
  await expect(
    page.getByText("No good reason to write to Elise"),
  ).toBeVisible();
  await expect(page.getByText("Tomas Reyes asked us not to")).toBeVisible();
  await page.getByRole("button", { name: /^Stopped/ }).click();
  await expect(page.getByText("No good reason to write to Elise")).toBeHidden();
});

test("cells copied from a spreadsheet land in the right place", async ({
  page,
}) => {
  await page.goto("/");
  const paste = (cells: string) =>
    page.getByLabel("Name").evaluate((field, text) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text", text);
      field.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true }),
      );
    }, cells);

  // The first paste may come before the page has woken up.
  await expect(async () => {
    await paste("Dana Whitlock\tCorvane Foods\tCFO\n");
    await expect(page.getByLabel("Name")).toHaveValue("Dana Whitlock", {
      timeout: 500,
    });
  }).toPass();
  await expect(page.getByLabel("Company")).toHaveValue("Corvane Foods");
  await expect(page.getByLabel("Role")).toHaveValue("CFO");

  await paste("Dana Whitlock\tCorvane Foods\nOwen Baptiste\tFernhill Energy");
  await expect(
    page.getByRole("button", { name: "Look into 2 prospects" }),
  ).toBeVisible();
});

test("an example fills in the form, and makes room once there is work", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, /^A name that many share/).click();
  await expect(page.getByLabel("Name")).toHaveValue("David Johnson");
  await expect(page.getByLabel(/^Role/)).toHaveValue("CFO");
  await expect(button(page, "Find a good reason")).toBeFocused();

  await start(page, "Tomas Reyes", "Halden Freight");
  await expect(
    heading(page, "Tomas Reyes asked us not to write"),
  ).toBeVisible();
  await page.goto("/");
  await expect(button(page, /^A name that many share/)).toBeHidden();
  await page.getByText("Or try one of these").click();
  await expect(button(page, /^A name that many share/)).toBeVisible();
});

test("a rep works through the drafts, strongest reason first", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Paste a list instead").click();
  await page
    .getByLabel(/^Your list/)
    .fill(
      "Priyanka Raman, Northgate Retail, COO\nDana Whitlock, Corvane Foods, CFO",
    );
  await button(page, "Look into 2 prospects").click();
  await expect(heading(page, "2 waiting for you")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: / of 10/ }),
  ).toHaveText([/Dana Whitlock/, /Priyanka Raman/]);

  await page.getByRole("link", { name: "Dana Whitlock" }).click();
  await button(page, "Approve").click();
  await page.getByRole("link", { name: /^Up next/ }).click();
  await expect(heading(page, "Priyanka Raman")).toBeVisible();
});

test("a change to the playbook shows in the next draft", async ({ page }) => {
  await page.goto("/playbook");
  await button(page, "Edit: Who we are").click();
  await page.getByLabel("Emails come from").fill("Noor");
  await button(page, "Save").click();
  await expect(page.getByText("Emails come from Noor")).toBeVisible();
  await start(page, "Dana Whitlock", "Corvane Foods");
  await expect(button(page, "Approve")).toBeEnabled();
  await expect(page.getByText(/^Noor/)).toBeVisible();

  await page.goto("/playbook");
  await button(page, "Go back to the original playbook").click();
  await button(page, "Throw them away").click();
  await expect(page.getByText("Emails come from Sam")).toBeVisible();
  await expect(button(page, /original playbook/)).toHaveCount(0);
});

test("a new record stops the next run", async ({ page }) => {
  await page.goto("/playbook");
  await button(page, "Add someone").click();
  await page.getByLabel("Company").last().fill("Corvane Foods");
  await page.getByLabel("What we know").selectOption("customer");
  await button(page, "Add").last().click();
  await expect(page.getByText("Everyone at Corvane Foods")).toBeVisible();
  await start(page, "Dana Whitlock", "Corvane Foods");
  await expect(
    heading(page, "Corvane Foods is already a customer"),
  ).toBeVisible();
});

test("a link can bring a prospect along", async ({ page }) => {
  await page.goto("/how-it-works");
  await page.getByRole("link", { name: /^Try it with Tomas/ }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Tomas Reyes",
  );
});

test("what you type before the page is awake is kept", async ({ page }) => {
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue().catch(() => {});
  });
  await page.goto("/", { waitUntil: "commit" });
  await page.getByLabel("Name").fill("Dana Whitlock");
  await page.getByLabel("Company").fill("Corvane Foods");

  const go = page.getByRole("button", { name: "Find a good reason" });
  await expect(go).toBeDisabled();
  await expect(go).toBeEnabled();
  await expect(page.getByLabel("Name")).toHaveValue("Dana Whitlock");
  await expect(page.getByLabel("Company")).toHaveValue("Corvane Foods");
});

test("a run opens only for the one who started it", async ({
  page,
  browser,
}) => {
  await start(page, "Dana Whitlock", "Corvane Foods");
  await expect(button(page, "Approve")).toBeEnabled();
  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await expect(heading(other, "There is nothing here")).toBeVisible();
  await expect(other.getByText("Dana Whitlock")).toHaveCount(0);
});

test("a wrong link says so", async ({ page }) => {
  await page.goto("/runs/nothing-here");
  await expect(heading(page, "There is nothing here")).toBeVisible();
});
