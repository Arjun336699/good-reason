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
const URL = "https://news.example/northgate-jobs";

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
  url: URL,
  publisher: "News",
  date: "2026-12-17",
};
const hit = {
  url: `${URL}/?utm_source=x`,
  title: "Northgate Retail to cut 1,200 jobs",
  age: "December 17, 2026",
};
const page = { url: URL, askedFor: URL, title: null };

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

function look(answer: ReasonAnswer) {
  const proof = prove(
    finding,
    person,
    { pages: [], hits: [hit], note: "" },
    TODAY,
  );
  const findings = worthJudging([finding], [proof]);
  const judgements = judge(findings, [proof], answer, TODAY);
  return { proof, findings, judgements };
}

describe("a page that shuts Claude out", () => {
  it("still leads to a warning when the headline is bad news", () => {
    const answer = label("job_cuts");
    const { proof, findings, judgements } = look(answer);
    expect(proof).toMatchObject({ ok: false, headline: hit.title });
    expect(pickReason(judgements)).toBeNull();
    const caution = findCaution(findings, judgements, answer, TODAY);
    expect(caution?.news).toEqual([
      { findingId: "F1", what: "Cutting 1,200 jobs", date: "2026-12-17" },
    ]);
    const { why } = explainNoDraft(person, [finding], judgements, "2027-02-24");
    expect(why).toBe("bad_time");
  });

  it("never gives a reason to write, however good the headline is", () => {
    expect(look(label(null)).judgements).toEqual([]);
  });
});

describe("no headline is kept", () => {
  const quote = "Northgate Retail will cut 1,200 jobs in its head office";
  it.each([
    ["when no search showed the page", { pages: [], hits: [] }],
    [
      "when the page is about another company",
      {
        pages: [{ ...page, text: `Eastgate news. ${finding.quote}` }],
        hits: [hit],
        company: "Southgate",
      },
    ],
    [
      "when the quote was found",
      { pages: [{ ...page, text: finding.quote }], hits: [hit] },
    ],
  ])("%s", (_, { pages, hits, ...other }) => {
    const proof = prove(
      finding,
      { ...person, ...other },
      { pages, hits, note: "" },
      TODAY,
    );
    expect(proof.headline).toBeUndefined();
  });

  it("but it is when the page opened and the quote isn't on it", () => {
    const proof = prove(
      { ...finding, quote },
      person,
      {
        pages: [{ ...page, text: "Subscribe to read this story." }],
        hits: [hit],
        note: "",
      },
      TODAY,
    );
    expect(proof).toMatchObject({ ok: false, headline: hit.title });
  });
});
