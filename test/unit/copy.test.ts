import { describe, expect, it, vi } from "vitest";
import { NOTHING } from "@/process/cost";
import { type ask, GeminiProblem } from "@/process/gemini";
import { searchFor } from "@/process/rules/text";
import { copyFrom } from "@/process/steps/copy";

const page = {
  url: "https://news.example/close",
  site: "News",
  quotes: ["Corvane Foods closes its books in eleven days"],
  who: { name: "Dana Whitlock", company: "Corvane Foods", companyAliases: [] },
};
type Question = Parameters<typeof ask>[0];
const failing = (...about: ConstructorParameters<typeof GeminiProblem>) =>
  vi.fn().mockRejectedValue(new GeminiProblem(...about));

it("does without a page that Gemini gets no answer about", async () => {
  const ask = failing("Gemini is busy right now.", "another_try");
  expect(await copyFrom(page, ask, vi.fn())).toEqual([null]);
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

describe("several quotes from one page", () => {
  const quotes = [
    "We still key in about nine thousand invoices a month",
    "Every plant we buy comes with its own way of paying bills",
  ];
  const opened = { kind: "page", url: page.url, problem: null } as const;
  /** Copies the opening that it was asked for, and opens the page for it. */
  const copying = (fails: (question: Question) => boolean = () => false) =>
    vi.fn(async (question: Question) => {
      if (fails(question)) {
        throw new GeminiProblem("Gemini went silent.", "another_question");
      }
      question.onActivity?.(opened);
      const texts = [...question.prompt.matchAll(/^- "(.+)", /gm)];
      const passages = texts.map(([, text]) => ({ text, said_by: null }));
      const nothing = { headline: null, date: null, names: [] };
      return {
        value: { ...nothing, passages, text_for_ai: [] },
        searched: [],
        opened: [page.url],
        cost: NOTHING,
      };
    }) as unknown as typeof ask;

  it("get a question each, and the page shows up once", async () => {
    const tell = vi.fn();
    const copies = await copyFrom({ ...page, quotes }, copying(), tell);
    expect(copies.map((copied) => copied?.text)).toEqual([
      "We still key in",
      "Every plant we buy",
    ]);
    expect(tell.mock.calls).toEqual([[{ ...opened, site: "News" }]]);
  });

  it("are asked about once more when the page opened for another one", async () => {
    let failed = false;
    const ask = copying(({ prompt }) => {
      if (failed || !prompt.includes("Every plant")) return false;
      failed = true;
      return true;
    });
    const copies = await copyFrom({ ...page, quotes }, ask, vi.fn());
    expect(copies.map((copied) => copied?.fromGoogle)).toEqual([false, false]);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("are looked up on Google only when their own question got no answer", async () => {
    const ask = copying(
      ({ web, prompt }) => web !== "search" && prompt.includes("Every plant"),
    );
    const copies = await copyFrom({ ...page, quotes }, ask, vi.fn());
    expect(
      copies.map((copied) => copied && [copied.text, copied.fromGoogle]),
    ).toEqual([
      ["We still key in", false],
      ["Every plant we buy", true],
    ]);
  });
});
