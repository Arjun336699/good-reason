import { describe, expect, it } from "vitest";
import { badNewsIn } from "@/process/rules/sensitive";
import { judge, type ReasonAnswer, reasonAnswer } from "@/process/steps/reason";
import type { About, Finding, Person, Proof } from "@/process/types";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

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
const judged = (
  found: Finding,
  label: Partial<Label>,
  proof: Partial<Proof> = {},
) =>
  judge(
    [found],
    [{ ...PROVEN, ...proof }],
    {
      findings: {
        F1: {
          bad_news: null,
          about: "their_company",
          when: "today",
          problem_id: "invoices",
          words: null,
          event: null,
          why: "",
          ...label,
        },
      },
      words_to_avoid: [],
    },
    { who: dana, playbook: FINANCE_PLAYBOOK, today: TODAY },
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
  const OWN = finding("We still type in our invoices by hand", "said_it");
  const team = { about: "their_team" } as const;
  const story = (...given: Parameters<typeof judged>) =>
    judged(...given).points.story;

  it("is told in their own words, when the page shows that", () => {
    expect(story(OWN, team, { ownWords: true })).toBe(4);
    // Otherwise "we" can be anybody, and an email mustn't say "you said".
    expect(story(OWN, team)).toBe(2);
    expect(judged(OWN, { ...team, words: "invoices" }).ruledOut).toBe(
      "The quote doesn't say who it is about",
    );
  });

  it("is about them, when a paper calls them by name", () => {
    const quote = "Whitlock's team types in its invoices by hand";
    expect(story(finding(quote, "said_it"), team, { ownWords: true })).toBe(3);
  });

  it("is about them, when only a reporter puts it into words", () => {
    const told = finding("The team types in its invoices by hand", "said_it");
    const label = { ...team, words: "invoices" };
    expect(judged(told, label, { aboutThem: true })).toMatchObject({
      points: { story: 3 },
      ruledOut: null,
    });
  });

  it("is their company's, when one of two readings says so", () => {
    const quote = "Corvane Foods types in its invoices";
    expect(story(finding(quote, "their_company"), team)).toBe(1);
    expect(story(finding(quote, "their_team"), team)).toBe(2);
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

it("never picks a story from years ago, however new the interview is", () => {
  const old = finding("When I joined, we typed in all invoices", "said_it");
  const label = { words: "invoices", when: "earlier" as const };
  expect(judged(old, label, { ownWords: true })).toMatchObject({
    longAgo: true,
    points: { story: 4, link: 3 },
    ruledOut: "A story from years ago",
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
  const schema = reasonAnswer([finding("Something")], FINANCE_PLAYBOOK);
  const { error } = schema.safeParse({ findings: {}, words_to_avoid: [] });
  expect(error?.issues.map(({ path }) => path)).toEqual([["findings", "F1"]]);
});
