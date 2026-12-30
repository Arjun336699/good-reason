import { describe, expect, it } from "vitest";
import { prove } from "@/process/steps/proof";
import {
  explainNoDraft,
  findCaution,
  judge,
  pickReason,
  type ReasonAnswer,
  worthJudging,
} from "@/process/steps/reason";
import type { Finding, OffLimits, Person } from "@/process/types";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

const TODAY = new Date("2026-12-26T09:00:00Z");

const person: Person = {
  name: "Priyanka Raman",
  firstName: "Priyanka",
  role: "COO",
  company: "Northgate Retail",
  companyAliases: [],
  since: null,
  source: null,
};
const finding: Finding = {
  id: "F1",
  about: "their_company",
  title: "Cutting 1,200 jobs",
  summary: "Northgate will cut 1,200 jobs.",
  quote: "Northgate Retail to cut 1,200 jobs",
  url: "https://news.example/northgate-jobs",
  publisher: "News",
  date: "2026-12-17",
};
/** What a second reading copied from the page. */
const COPIED = {
  text: `Shops in trouble\nDec. 17, 2026\n${finding.quote} by spring`,
  passages: [{ text: `${finding.quote} by spring`, said_by: null }],
  fromGoogle: false,
};

describe("a finding counts as proven", () => {
  it("when a second reading has the same words, name and date", () => {
    expect(prove(finding, person, COPIED, TODAY)).toEqual({
      id: "F1",
      ok: true,
      problem: null,
      dateFrom: "page",
    });
  });

  it("when only Google shows the words, and then the rep can see that", () => {
    const copied = { ...COPIED, fromGoogle: true };
    expect(prove(finding, person, copied, TODAY)).toMatchObject({
      ok: true,
      fromGoogle: true,
    });
  });

  it("but not its date, when only the first reading has it", () => {
    const copied = {
      ...COPIED,
      text: COPIED.text.replace("Dec. 17, 2026", ""),
    };
    expect(prove(finding, person, copied, TODAY).dateFrom).toBe("none");
    const url = "https://news.example/2026/12/17/northgate-jobs";
    expect(prove({ ...finding, url }, person, copied, TODAY).dateFrom).toBe(
      "page",
    );
  });
});

describe("words count as their own", () => {
  const quote = "We approve a new supplier in six weeks";
  const own = { ...finding, about: "said_it" as const, quote };
  const saidBy = (said_by: string | null) => ({
    text: `Priyanka Raman, Northgate Retail\n${quote}, she said`,
    passages: [{ text: `${quote}, she said`, said_by }],
    fromGoogle: false,
  });
  const theirOwn = (...given: Parameters<typeof saidBy>) =>
    prove(own, person, saidBy(...given), TODAY).ownWords ?? false;

  it("only when the page says so", () => {
    expect(theirOwn("Priyanka Raman, COO")).toBe(true);
    expect(theirOwn("Tom Ellery")).toBe(false);
    expect(theirOwn(null)).toBe(false);
  });

  it("only when the first reading says so too", () => {
    const news = { ...own, about: "their_team" as const };
    const { ok, ownWords } = prove(news, person, saidBy("Raman"), TODAY);
    expect({ ok, ownWords }).toEqual({ ok: true, ownWords: undefined });
  });

  it.each([
    "Her team approves a new supplier in six weeks",
    "In the US it takes six weeks to approve a supplier",
  ])("only when they say I or we in it: %s", (words) => {
    const copied = {
      text: `Priyanka Raman\n${words}`,
      passages: [{ text: words, said_by: "Priyanka Raman" }],
      fromGoogle: false,
    };
    const proof = prove({ ...own, quote: words }, person, copied, TODAY);
    expect(proof).toMatchObject({ ok: true, aboutThem: true });
    expect(proof.ownWords).toBeUndefined();
  });

  it("only for the place where the quote is", () => {
    const page = saidBy(null);
    const other = { text: "Our buyers are fast", said_by: "Priyanka Raman" };
    const copied = { ...page, passages: [...page.passages, other] };
    expect(prove(own, person, copied, TODAY).ownWords).toBeUndefined();
  });

  it("when the rep pasted them, because nobody else can know", () => {
    const pasted = { ...own, url: null };
    const copied = { text: quote, passages: [], fromGoogle: false };
    expect(prove(pasted, person, copied, TODAY).ownWords).toBe(true);
  });
});

describe("a finding is dropped for good", () => {
  it.each([
    [
      "when the page is about another company",
      finding,
      { ...person, company: "Southgate" },
      "The page doesn't name Southgate",
    ],
    [
      "when it's personal, and the page doesn't name the person",
      { ...finding, about: "about_them" as const },
      person,
      "The page doesn't name Priyanka Raman at Northgate Retail",
    ],
    [
      "when it's old",
      { ...finding, date: "2025-11-30" },
      person,
      "Older than a year",
    ],
  ])("%s", (_, finding, person, problem) => {
    const proof = prove(finding, person, COPIED, TODAY);
    expect(proof).toMatchObject({ ok: false, problem });
    expect(worthJudging([finding], [proof])).toEqual([]);
  });
});

describe("a finding that nobody could confirm", () => {
  const answer = (offLimits: OffLimits | null): ReasonAnswer => ({
    findings: {
      F1: {
        bad_news: offLimits,
        about: "their_company",
        when: "today",
        problem_id: "growth",
        words: "1,200 jobs",
        event: "reorganisation",
        why: "",
      },
    },
    words_to_avoid: [],
  });
  const look = (
    finding: Finding,
    text: string | null,
    answer: ReasonAnswer,
  ) => {
    const copied =
      text === null ? null : { text, passages: [], fromGoogle: false };
    const proof = prove(finding, person, copied, TODAY);
    const findings = worthJudging([finding], [proof]);
    const judgements = judge(findings, [proof], answer, {
      who: person,
      playbook: FINANCE_PLAYBOOK,
      today: TODAY,
    });
    return { findings, judgements };
  };

  it.each([
    ["the page didn't open", null],
    [
      "its words aren't on the page",
      "Subscribe to read about Northgate Retail",
    ],
  ])("still leads to a warning when it's bad news and %s", (_, text) => {
    const labels = answer("job_cuts");
    const { findings, judgements } = look(finding, text, labels);
    expect(pickReason(judgements)).toBeNull();
    const caution = findCaution(findings, judgements, labels, TODAY);
    expect(caution?.news).toEqual([
      { findingId: "F1", what: "Cutting 1,200 jobs", date: "2026-12-17" },
    ]);
    const { why } = explainNoDraft(person, [finding], judgements, "2027-02-24");
    expect(why).toBe("bad_time");
  });

  it("never gives a reason to write, however good it sounds", () => {
    const good = {
      ...finding,
      title: "A new site",
      quote: "Northgate Retail opens a site in Leeds",
    };
    expect(look(good, null, answer(null)).judgements).toEqual([]);
  });
});
