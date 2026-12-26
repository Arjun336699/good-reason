import { describe, expect, it } from "vitest";
import { DEFAULT_PLAYBOOK } from "@/playbook/default";
import { badNewsIn } from "@/process/rules/sensitive";
import { judge, type ReasonAnswer, reasonAnswer } from "@/process/steps/reason";
import type { About, Finding, Person, Proof } from "@/process/types";

const TODAY = new Date("2026-12-26T09:00:00Z");

const finding = (quote: string, about: About = "their_company"): Finding => ({
  id: "F1",
  about,
  title: "What happened",
  summary: "",
  quote,
  url: "https://news.example/1",
  publisher: "News",
  date: "2026-12-17",
});
const PROVEN: Proof = { id: "F1", ok: true, problem: null, dateFrom: "page" };
const dana: Person = {
  name: "Dana Whitlock",
  firstName: "Dana",
  role: "CFO",
  company: "Corvane Foods",
  companyAliases: [],
  since: null,
  source: null,
};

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
    { who: dana, playbook: DEFAULT_PLAYBOOK, today: TODAY },
  )[0];

describe("a finding is tied to a problem we solve", () => {
  const invoices = finding("Corvane Foods types in its invoices by hand");

  it.each<[string, Partial<Label>, string]>([
    ["when the quote names it", { words: "its  Invoices" }, "names_it"],
    ["when the words are Gemini's own", { words: "paying suppliers" }, "none"],
    ["when half a word fits", { words: "types in its invoic" }, "none"],
    ["when something changed", { event: "new_system" }, "makes_it_likely"],
    [
      "when it is none of our problems",
      { problem_id: "none", words: "its invoices", event: "new_system" },
      "none",
    ],
  ])("%s", (_, label, link) => {
    expect(judged(invoices, label).link).toBe(link);
  });

  it.each([
    ["purchasing", "Corvane Foods looks for ways to control what AI costs"],
    ["growth", "Corvane Foods wants its finance team to grow into a partner"],
    ["close", "Corvane Foods sold more in three months than ever before"],
  ])("only when it uses a word of the playbook's for %s", (problem_id, quote) => {
    const label = { problem_id, words: quote };
    expect(judged(finding(quote), label).link).toBe("none");
  });

  it.each([
    ["close", "Corvane Foods is reconciling 40 ledgers"],
    ["purchasing", "Corvane Foods approves a new supplier in six weeks"],
    ["invoices", "Corvane Foods runs five ERPs"],
  ])("in whatever form that word comes for %s", (problem_id, quote) => {
    const label = { problem_id, words: quote };
    expect(judged(finding(quote), label).link).toBe("names_it");
  });
});

describe("whose story it is", () => {
  const OWN = "We still type in our invoices by hand";

  it.each<[string, Finding, About, number]>([
    ["their own words", finding(OWN, "said_it"), "said_it", 4],
    // The two readings don't agree, so an email mustn't say "you told …".
    ["somebody's words", finding(OWN, "their_team"), "said_it", 2],
    [
      "about them, when a paper writes about them",
      finding("Whitlock's team types in its invoices by hand", "said_it"),
      "said_it",
      3,
    ],
    [
      "their company's, when one reading says so",
      finding("Corvane Foods types in its invoices", "their_company"),
      "about_them",
      1,
    ],
  ])("%s", (_, found, about, story) => {
    expect(judged(found, { about }).points.story).toBe(story);
  });

  it("has to be in the quote", () => {
    const label = { words: "invoices", event: "expansion" as const };
    const vague = "The company still types in its invoices by hand";
    const nobody = "The quote doesn't say who it is about";
    expect(judged(finding(vague), label).ruledOut).toBe(nobody);
    // A job ad hardly ever does, and the rep knows what they pasted.
    const ad = { ...label, event: "hiring" as const };
    expect(judged(finding(vague), ad).ruledOut).toBeNull();
    const pasted = { ...finding(vague), url: null };
    expect(judged(pasted, label).ruledOut).toBeNull();
    const named = vague.replace("The company", "Corvane Foods's office");
    expect(judged(finding(named), label).ruledOut).toBeNull();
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
