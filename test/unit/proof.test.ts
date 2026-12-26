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
const COPIED = `Shops in trouble\nDec. 17, 2026\n${finding.quote} by spring`;

describe("a finding counts as proven", () => {
  it("when a second reading has the same words, name and date", () => {
    expect(prove(finding, person, COPIED, TODAY)).toEqual({
      id: "F1",
      ok: true,
      problem: null,
      dateFrom: "page",
    });
  });

  it("but not its date, when only the first reading has it", () => {
    const copied = COPIED.replace("Dec. 17, 2026", "");
    expect(prove(finding, person, copied, TODAY).dateFrom).toBe("none");
    const url = "https://news.example/2026/12/17/northgate-jobs";
    expect(prove({ ...finding, url }, person, copied, TODAY).dateFrom).toBe(
      "page",
    );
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
  const label = (offLimits: OffLimits | null): ReasonAnswer => ({
    findings: [
      {
        id: "F1",
        about: "their_company",
        problem_id: "growth",
        link: "names_it",
        why: "",
        off_limits: offLimits,
      },
    ],
    words_to_avoid: [],
  });
  const look = (copied: string | null, answer: ReasonAnswer) => {
    const proof = prove(finding, person, copied, TODAY);
    const findings = worthJudging([finding], [proof]);
    return { findings, judgements: judge(findings, [proof], answer, TODAY) };
  };

  it.each([
    ["the page didn't open", null],
    [
      "its words aren't on the page",
      "Subscribe to read about Northgate Retail",
    ],
  ])("still leads to a warning when it's bad news and %s", (_, copied) => {
    const answer = label("job_cuts");
    const { findings, judgements } = look(copied, answer);
    expect(pickReason(judgements)).toBeNull();
    const caution = findCaution(findings, judgements, answer, TODAY);
    expect(caution?.news).toEqual([
      { findingId: "F1", what: "Cutting 1,200 jobs", date: "2026-12-17" },
    ]);
    const { why } = explainNoDraft(person, [finding], judgements, "2027-02-24");
    expect(why).toBe("bad_time");
  });

  it("never gives a reason to write, however good it sounds", () => {
    expect(look(null, label(null)).judgements).toEqual([]);
  });
});
