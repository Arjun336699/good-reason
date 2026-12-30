import { describe, expect, it, vi } from "vitest";
import { siteOf } from "@/process/rules/text";
import {
  apart,
  isInterview,
  readInFull,
  toFinding,
} from "@/process/steps/news";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

const answer = {
  url: "https://news.example/2026/close",
  publisher: "Finance Weekly",
  date: "2026-12-10",
  quote: "Corvane Foods closes its books in eleven days",
  title: "Its close takes eleven days",
  summary: "Corvane needs eleven days for its close.",
  about: "their_company",
};

it("links to a search when Gemini only has a picture from the page", () => {
  const picture = "https://news.example/files/close.jpg?width=1080";
  const { url = "" } = toFinding({ ...answer, url: picture }, "F1") ?? {};
  expect(url).toBe(
    "https://www.google.com/search?q=Finance%20Weekly%20Its%20close%20takes%20eleven%20days",
  );
  expect(siteOf(String(url), answer.publisher)).toBe("Finance Weekly");
  expect(toFinding(answer, "F1")?.url).toBe(answer.url);
});

it("takes an interview apart, quote by quote", () => {
  const { url, publisher, date, about, ...first } = answer;
  const second = { ...first, quote: "We run four ledgers" };
  const page = { url, publisher, date };
  const entry = { ...page, quotes: [first, second] };
  expect(apart(entry).map((raw, n) => toFinding(raw, `F${n + 1}`))).toEqual([
    { ...page, ...first, about: "said_it", id: "F1" },
    { ...page, ...second, about: "said_it", id: "F2" },
  ]);
  expect([entry, answer].map(isInterview)).toEqual([true, false]);
});

it("leaves out papers that somebody uploaded", () => {
  expect(toFinding({ ...answer, publisher: "Scribd" }, "F1")).toBeNull();
});

describe("the whole interview", () => {
  const dana = {
    name: "Dana Whitlock",
    firstName: "Dana",
    role: "Chief Financial Officer",
    company: "Corvane Foods",
    companyAliases: [],
    since: null,
    source: null,
  };
  const { url, publisher, date, title, summary } = answer;
  const fromExtracts = { url, publisher, date, quotes: [] };

  /** What is left of these passages. The ones from years ago start with "Back then". */
  async function read(theySay: string[], reporterSays: string[] = []) {
    const passages = (quotes: string[]) =>
      quotes.map((quote) => ({
        ...{ quote, title, summary },
        when: quote.startsWith("Back then") ? "earlier" : "today",
      }));
    const value = {
      publisher,
      they_say: passages(theySay),
      reporter_says: passages(reporterSays),
    };
    const { quotes } = await readInFull(
      fromExtracts,
      dana,
      FINANCE_PLAYBOOK,
      new Date("2026-12-27"),
      vi.fn().mockResolvedValue({ value, searched: [], opened: [url] }),
      vi.fn(),
    );
    return quotes.map(({ quote }) => quote);
  }

  const proud = "I am proudest of the mentors we have";
  const partner = "We are a partner to every other team now";
  const weekly = "I meet all of my managers on a Monday";
  const audit = "We gave the audit samples to an AI agent in May";
  const named = "Whitlock keeps the reconciliations in one spreadsheet";
  const nameless = "The project looked at every journal entry";

  it("goes on with the four passages that tell the most", async () => {
    expect(
      await read([proud, partner, weekly, audit], [nameless, named]),
    ).toEqual([audit, named, proud, partner]);
  });

  it("goes on with what there is when it tells little", async () => {
    expect(await read([proud], [nameless])).toEqual([proud, nameless]);
  });

  it("leaves out what was years ago", async () => {
    expect(await read([`Back then ${audit}`, partner])).toEqual([partner]);
  });
});
