import { expect, it } from "vitest";
import { checkDraft } from "@/process/rules/draft-checks";
import type { Draft, Finding, Person } from "@/process/types";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

const finding: Finding = {
  id: "F1",
  about: "said_it",
  title: "Close takes eleven days across 14 entities",
  summary: "He said the close takes eleven days, because of 14 entities.",
  quote: "our close still takes eleven days",
  url: "https://news.example/close",
  publisher: "Finance Weekly",
  date: "2026-12-10",
};
const person: Person = {
  name: "Owen Baptiste",
  firstName: "Owen",
  role: "Head of Finance",
  company: "Macy's",
  companyAliases: [],
  since: null,
  source: null,
};

/** What a check says to a draft that opens like this. Null when it passes. */
function check(
  id: Draft["checks"][number]["id"],
  opening: string,
  {
    requests = [] as string[],
    ownWords = ["F1"],
    question = "Which day would you drop first?",
    quote = finding.quote,
  } = {},
) {
  const sentences = [
    { text: opening, source: "F1" },
    { text: question, source: null },
  ];
  const checks = checkDraft(
    { subject: "eleven days", sentences },
    {
      reasonId: "F1",
      findings: [{ ...finding, quote }],
      ownWords,
      playbook: FINANCE_PLAYBOOK,
      person,
      caution: null,
      requests,
    },
  );
  return checks.find((check) => check.id === id)?.detail;
}
const claims = (
  ...given: Parameters<typeof check> extends [string, ...infer R] ? R : never
) => check("claims", ...given);

it("lets a draft say what the quote says", () => {
  expect(claims("You said that the close at Macy's takes 11 days.")).toBeNull();
});

it("doesn't say where, because a page may only repeat an interview", () => {
  expect(claims("You told Finance Weekly that it takes eleven days.")).toBe(
    "“Finance Weekly” isn't in any source.",
  );
});

it("doesn't sell an old story as news", () => {
  const quote = "He cut the close to eleven days, years before anyone used AI";
  const cut = "You cut the close to eleven days";
  expect(claims(`${cut}.`, { quote })).toContain("sounds new");
  expect(claims(`${cut} years ago.`, { quote })).toBeNull();
  expect(claims(`${cut} long before AI.`, { quote })).toBeNull();
});

it("doesn't take the day of an interview for the day it happened", () => {
  const began = "you began to close in eleven days";
  expect(claims(`In December 2026, ${began}.`)).toContain("in December");
  expect(claims("You said in December 2026 that it takes 11 days.")).toBeNull();
  const quote = "since Dec. 1 our close takes eleven days";
  expect(claims(`In December, ${began}.`, { quote })).toBeNull();
  const requests = ["Say that it was in December"];
  expect(claims(`In December, ${began}.`, { requests })).toBeNull();
});

it("goes by the quote, not by Gemini's own summary of the page", () => {
  expect(claims("Your 14 entities take eleven days to close.")).toBe(
    "“14” isn't in any source.",
  );
});

it("lets in what only the rep can know, once they have asked for it", () => {
  const opening = "We met in Chicago, where you said the close takes 11 days.";
  expect(claims(opening)).toBe("“Chicago” isn't in any source.");
  const requests = ["Mention that we met in Chicago"];
  expect(claims(opening, { requests })).toBeNull();
});

it("never puts words in their mouth", () => {
  const opening = "You said that the close takes eleven days.";
  expect(claims(opening, { ownWords: [] })).toContain("“You said” isn't true.");
  const lately = "You recently said that the close takes eleven days.";
  expect(claims(lately, { ownWords: [] })).toContain("“You recently said”");
  const plain = "Your close takes eleven days at Macy's.";
  expect(claims(plain, { ownWords: [] })).toBeNull();
  const question = "Is it slow because, as you said, there are many entities?";
  expect(claims(plain, { ownWords: [], question })).toContain("“you said”");
  // Unless the rep was there.
  const requests = ["She told me over lunch that it's because of the entities"];
  expect(claims(plain, { ownWords: [], question, requests })).toBeNull();
});

it("writes to them, not about them", () => {
  const byName = "The close takes Baptiste's team eleven days.";
  expect(check("opening", byName)).toContain("Write to them as “you”");
  expect(check("opening", "Your close takes eleven days.")).toBeNull();
});
