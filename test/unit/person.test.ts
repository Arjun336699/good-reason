import { describe, expect, it } from "vitest";
import { DEFAULT_PLAYBOOK } from "@/playbook/default";
import { draftPrompt } from "@/process/steps/draft";
import { newsPrompt } from "@/process/steps/news";
import { decidePerson, jobOf, type PersonAnswer } from "@/process/steps/person";

const TODAY = new Date("2026-12-26T09:00:00Z");
const URL = "https://harrow.example/news/cfo";

type Move = NonNullable<PersonAnswer["move"]>;

/** Claude found her at Harrow Mills, and read what comes next for her. */
const whatNext = (next: Pick<Move, "status" | "to_role" | "to_company">) =>
  decidePerson(
    { name: "Nadia Brandt", company: "Harrow Mills", role: "", note: "" },
    {
      value: {
        people: [
          {
            name: "Nadia Brandt",
            first_name: "Nadia",
            role: "Chief Financial Officer",
            company: "Harrow Mills",
            company_aliases: ["Harrow"],
            since: "2019-11",
            tell_apart: "Finance chief of a flour maker",
            url: URL,
            quote: null,
            at_listed_company: true,
          },
        ],
        move: {
          ...next,
          from_role: "Chief Financial Officer",
          from_company: "Harrow Mills",
          date: "2027-04-02",
          url: URL,
          quote: "Brandt starts in the new job on April 2, 2027",
          successor: { name: "Ola Stein", role: "Chief Financial Officer" },
        },
        is_private_person: false,
      },
      pages: [],
      hits: [],
    },
  );

it("doesn't ask about a new job at the same company", () => {
  const decision = whatNext({
    status: "will_move",
    to_role: "Chief Executive Officer",
    to_company: "Harrow Mills Inc.",
  });
  expect(decision.question).toBeNull();
  expect(decision.person).toMatchObject({ role: "Chief Financial Officer" });
});

it("always says when someone has died, whatever else Claude filled in", () => {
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
  const decision = whatNext({
    status: "will_move",
    to_role: "Chief Financial Officer",
    to_company: "The Quillon Company",
  });

  it("is a question for the rep", () => {
    expect(decision.question).toMatchObject({
      kind: "moved",
      title: "Nadia Brandt is about to leave Harrow Mills",
      text: "The list is out of date. They will become Chief Financial Officer, The Quillon Company, from 2 April 2027.",
    });
    expect(decision.question?.options.map((option) => option.label)).toEqual([
      "Write to Nadia Brandt about the new job",
      "Write to Ola Stein instead",
      "Drop this one",
    ]);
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
      caution: null,
      request: null,
      requests: [],
    };
    expect(draftPrompt(brief, DEFAULT_PLAYBOOK, TODAY)).toContain(
      "They aren't in that job yet.",
    );

    const inApril = new Date("2027-04-02T09:00:00Z");
    expect(jobOf(person, inApril)).toBe(
      "Chief Financial Officer at The Quillon Company",
    );
    expect(draftPrompt(brief, DEFAULT_PLAYBOOK, inApril)).not.toContain(
      "They aren't in that job yet.",
    );
  });
});
