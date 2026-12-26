import { expect, it, vi } from "vitest";
import { GeminiProblem } from "@/process/gemini";
import { searchFor } from "@/process/rules/text";
import { copyFrom } from "@/process/steps/copy";

const page = {
  url: "https://news.example/close",
  site: "News",
  quotes: ["Corvane Foods closes its books in eleven days"],
  who: { name: "Dana Whitlock", company: "Corvane Foods", companyAliases: [] },
};
const failing = (...about: ConstructorParameters<typeof GeminiProblem>) =>
  vi.fn().mockRejectedValue(new GeminiProblem(...about));

it("does without a page that Gemini gets no answer about", async () => {
  const ask = failing("Gemini is busy right now.", "another_try");
  expect(await copyFrom(page, ask, vi.fn())).toBeNull();
  // First the page itself, then what Google shows of it.
  expect(ask.mock.calls.map(([{ web }]) => web)).toEqual([
    { page: page.url },
    "search",
  ]);
});

it("passes on what is wrong with the account", async () => {
  const ask = failing("The Gemini account is out of credit.");
  await expect(copyFrom(page, ask, vi.fn())).rejects.toThrow("out of credit");
});

it("goes straight to Google when nobody knows the page's address", async () => {
  const ask = failing("Gemini went silent.", "another_question");
  await copyFrom({ ...page, url: searchFor("News close") }, ask, vi.fn());
  expect(ask.mock.calls.map(([{ web }]) => web)).toEqual(["search"]);
});
