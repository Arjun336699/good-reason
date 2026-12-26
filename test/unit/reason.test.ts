import { describe, expect, it } from "vitest";
import { DEFAULT_PLAYBOOK } from "@/playbook/default";
import { badNewsIn } from "@/process/rules/sensitive";
import { judge, type ReasonAnswer, reasonAnswer } from "@/process/steps/reason";
import type { Finding, Proof } from "@/process/types";

const TODAY = new Date("2026-12-26T09:00:00Z");

const finding = (quote: string, title = "What happened"): Finding => ({
  id: "F1",
  about: "their_company",
  title,
  summary: "",
  quote,
  url: "https://news.example/1",
  publisher: "News",
  date: "2026-12-17",
});
const PROVEN: Proof = { id: "F1", ok: true, problem: null, dateFrom: "page" };

type Label = ReasonAnswer["findings"][string];
const judged = (found: Finding, label: Partial<Label>) =>
  judge(
    [found],
    [PROVEN],
    {
      findings: {
        F1: {
          bad_news: null,
          about: "their_company",
          problem_id: "invoices",
          words: null,
          event: null,
          why: "",
          ...label,
        },
      },
      words_to_avoid: [],
    },
    TODAY,
  )[0];

describe("a finding is tied to a problem we solve", () => {
  const deal = finding("Corvane Foods bought four plants this year");

  it.each<[string, Partial<Label>, string]>([
    ["when the quote names it", { words: "four  Plants" }, "names_it"],
    ["when the words are Gemini's own", { words: "paying suppliers" }, "none"],
    ["when half a word fits", { words: "Foods bought four plan" }, "none"],
    ["when something changed", { event: "acquisition" }, "makes_it_likely"],
    [
      "when it is none of our problems",
      { problem_id: "none", words: "four plants", event: "acquisition" },
      "none",
    ],
  ])("%s", (_, label, link) => {
    expect(judged(deal, label).link).toBe(link);
  });
});

describe("bad news", () => {
  it.each([
    ["Allstate cuts more than 400 technology jobs", "job_cuts"],
    ["The bank will eliminate about 2,000 roles", "job_cuts"],
    ["Another round of layoffs is planned", "job_cuts"],
    ["The plant's closure means 300 redundancies", "job_cuts"],
    ["A cyberattack took its systems down", "security_breach"],
    ["Data breaches hit three insurers", "security_breach"],
    ["Retirees filed a class action over the plan", "legal_trouble"],
    ["It reported a net loss of $40 million", "money_trouble"],
  ])("is spotted without Gemini: %s", (text, kind) => {
    expect(badNewsIn(text)).toBe(kind);
    expect(judged(finding(text), {}).offLimits).toBe(kind);
  });

  it.each([
    "It will add 400 jobs in Ohio",
    "She cut the monthly close from nine days to four",
    "The new role covers finance and tax",
    "One ledger took the redundancies out of the monthly close",
    "It opened a security center in Austin",
  ])("isn't seen where there is none: %s", (text) => {
    expect(badNewsIn(text)).toBeNull();
  });
});

it("makes Gemini judge every finding, by its id", () => {
  const schema = reasonAnswer([finding("Something")], DEFAULT_PLAYBOOK);
  const { error } = schema.safeParse({ findings: {}, words_to_avoid: [] });
  expect(error?.issues.map(({ path }) => path)).toEqual([["findings", "F1"]]);
});
