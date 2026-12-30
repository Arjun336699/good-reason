import { describe, expect, it } from "vitest";
import { draftPrompt } from "@/process/steps/draft";
import { newsPrompt } from "@/process/steps/news";
import { decidePerson, jobOf, PersonAnswer } from "@/process/steps/person";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

const TODAY = new Date("2026-12-26T09:00:00Z");
const URL = "https://harrow.example/news/cfo";

type Move = NonNullable<PersonAnswer["move"]>;
type Candidate = PersonAnswer["people"][number];

const NADIA: Candidate = {
  name: "Nadia Brandt",
  first_name: "Nadia",
  role: "Chief Financial Officer",
  company: "Harrow Mills",
  company_aliases: ["Harrow"],
  since: "2019-11",
  tell_apart: "Finance chief of a flour maker",
  url: URL,
  site: "Harrow Mills",
  quote: null,
  at_listed_company: true,
};

/** Gemini found her at Harrow Mills, and read what comes next for her. */
const whatNext = (
  next: Pick<Move, "status" | "to_role" | "to_company"> & Partial<Move>,
  people = [NADIA],
) =>
  decidePerson(
    { name: "Nadia Brandt", company: "Harrow Mills", role: "", note: "" },
    PersonAnswer.parse({
      people,
      move: {
        from_role: "Chief Financial Officer",
        from_company: "Harrow Mills",
        leaves: "2027-03-01",
        starts: "2027-04-02",
        url: URL,
        site: "Harrow Mills",
        quote: "Brandt starts in the new job on April 2, 2027",
        successor: { name: "Ola Stein", role: "Chief Financial Officer" },
        ...next,
      },
      is_private_person: false,
    }),
  );

describe("a new job at the same company", () => {
  const chair = { ...NADIA, role: "Executive Chair", since: "2026-09" };
  const nowChair = {
    status: "has_moved" as const,
    to_role: "Executive Chair",
    to_company: "Harrow Mills",
    starts: "2026-09-01",
  };

  it("is no question for the rep", () => {
    const { question, person } = whatNext({
      status: "will_move",
      to_role: "Chief Executive Officer",
      to_company: "Harrow Mills Inc.",
    });
    expect(question).toBeNull();
    expect(person).toMatchObject({ role: "Chief Financial Officer" });
  });

  it.each([
    ["nobody", []],
    ["them in the old one", [NADIA]],
  ])("counts when Gemini tells of it, but lists %s", (_, people) => {
    const { question, person } = whatNext(nowChair, people);
    expect(question).toBeNull();
    expect(person).toMatchObject({
      name: "Nadia Brandt",
      firstName: "Nadia",
      role: "Executive Chair",
      company: "Harrow Mills",
      since: "2026-09-01",
    });
  });

  it.each([
    ["Quillon Foods and Harrow Mills", "Quillon Foods", []],
    ["Quillon Foods", "Quillon Foods Inc.", ["Harrow Mills", "Harrow"]],
  ])("is seen when the news calls the company %s", (to_company, company, company_aliases) => {
    const { question, person } = whatNext({ ...nowChair, to_company }, [
      { ...chair, company, company_aliases, at_listed_company: false },
    ]);
    expect(question).toBeNull();
    expect(person).toMatchObject({ role: "Executive Chair", company });
    expect(person?.companyAliases).toContain("Harrow Mills");
  });

  it("isn't mixed up with one at another company", () => {
    const elsewhere = { ...nowChair, to_company: "Harrow Mills Logistics" };
    for (const person of [NADIA, { ...chair, company: "Harrow Logistics" }]) {
      expect(whatNext(elsewhere, [person]).question?.title).toBe(
        "Nadia Brandt has left Harrow Mills",
      );
    }
  });
});

it("doesn't say that someone left the company when no page does", () => {
  // The small model wrote "None" here instead of leaving the gap.
  const unknown = { to_role: "None", to_company: "None", starts: null };
  const { question } = whatNext({
    status: "has_moved",
    ...unknown,
    leaves: "2025-01-01",
  });
  expect(question).toMatchObject({
    title: "Nadia Brandt is no longer Chief Financial Officer at Harrow Mills",
    text: "The list is out of date since 1 January 2025, and no page says what they do now.",
  });
  expect(question?.options.map((option) => option.id)).toEqual([
    "successor",
    "drop",
  ]);
  expect(whatNext({ status: "will_move", ...unknown }).question).toMatchObject({
    title:
      "Nadia Brandt is stepping down as Chief Financial Officer at Harrow Mills",
    text: "No page says what they will do next. Their last day is 1 March 2027.",
  });
});

it("always says when someone has died, whatever else Gemini filled in", () => {
  const decision = whatNext({
    status: "has_died",
    to_role: "Chief Financial Officer",
    to_company: "Harrow Mills",
  });
  expect(decision.question?.title).toBe("Nadia Brandt has died");
  expect(decision.question?.options.map((option) => option.id)).toEqual([
    "successor",
    "drop",
  ]);
});

describe("someone who is about to change jobs", () => {
  const toQuillon = {
    status: "will_move" as const,
    to_role: "Chief Financial Officer",
    to_company: "The Quillon Company",
  };
  const decision = whatNext(toQuillon);

  it("is a question for the rep", () => {
    expect(decision.question).toMatchObject({
      kind: "moved",
      title: "Nadia Brandt is about to leave Harrow Mills",
      text: "They will become Chief Financial Officer, The Quillon Company, from 2 April 2027. Their last day is 1 March 2027.",
    });
    expect(decision.question?.options.map((option) => option.label)).toEqual([
      "Write to Nadia Brandt about the new job",
      "Write to Ola Stein instead",
      "Drop this one",
    ]);
  });

  it("isn't given a first day that no page has", () => {
    const { question, person } = whatNext({ ...toQuillon, starts: null });
    expect(person).toBeNull();
    expect(question?.text).toBe(
      "They will become Chief Financial Officer, The Quillon Company. Their last day is 1 March 2027.",
    );
  });

  it("never reads as if they had started already", () => {
    const [person] = decision.question ? decision.candidates : [];
    expect(jobOf(person, TODAY)).toBe(
      "next Chief Financial Officer at The Quillon Company, from 2027-04-02",
    );
    expect(newsPrompt(person, "", TODAY)).toContain(
      "Starts this job on: 2027-04-02",
    );
    const brief = {
      person,
      reason: {
        id: "F1",
        about: "about_them" as const,
        title: "Joins Quillon",
        summary: "She becomes CFO in April.",
        quote: "Brandt will join Quillon on April 2, 2027",
        url: URL,
        publisher: "Harrow Mills",
        date: "2026-12-20",
      },
      judgement: {
        id: "F1",
        problemId: "growth",
        link: "makes_it_likely" as const,
        why: "She takes over a finance team that is being brought together.",
        offLimits: null,
        points: { story: 3, link: 2, fresh: 3, total: 8 },
        ruledOut: null,
      },
      others: [],
      ownWords: [],
      caution: null,
      request: null,
      requests: [],
    };
    expect(draftPrompt(brief, FINANCE_PLAYBOOK, TODAY)).toContain(
      "They aren't in that job yet.",
    );

    const inApril = new Date("2027-04-02T09:00:00Z");
    expect(jobOf(person, inApril)).toBe(
      "Chief Financial Officer at The Quillon Company",
    );
    expect(draftPrompt(brief, FINANCE_PLAYBOOK, inApril)).not.toContain(
      "They aren't in that job yet.",
    );
  });
});
