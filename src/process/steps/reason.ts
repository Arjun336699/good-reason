import { z } from "zod";
import type { Playbook } from "@/playbook/types";
import { ageInDays } from "../rules/dates";
import { byStrength, CAUTION_DAYS, ruledOut, score } from "../rules/score";
import { WORDS_TO_AVOID } from "../rules/sensitive";
import type {
  Caution,
  Finding,
  Judgement,
  NoDraft,
  Person,
  Proof,
} from "../types";
import { origin } from "./news";
import { jobOf } from "./person";

/**
 * Step 5. Which finding is a good reason to write? Claude labels each proven finding.
 * It never sees a score. Code turns the labels into points and picks.
 */

export const ReasonAnswer = z.object({
  findings: z.array(
    z.object({
      id: z.string(),
      about: z.enum(["said_it", "about_them", "their_team", "their_company"]),
      problem_id: z
        .string()
        .nullable()
        .describe("The one problem it touches, or null"),
      link: z
        .enum(["names_it", "makes_it_likely", "none"])
        .describe(
          "names_it: the source itself talks about this problem. makes_it_likely: an event that usually brings this problem within months. none: you would have to stretch.",
        ),
      why: z
        .string()
        .describe(
          "For the rep: why this matters to this person now, in at most 20 plain words",
        ),
      off_limits: z
        .enum([
          "job_cuts",
          "legal_trouble",
          "money_trouble",
          "security_breach",
          "accident",
          "scandal",
          "health",
          "family",
          "politics",
        ])
        .nullable()
        .describe(
          "Set if opening a sales email with this would be in bad taste",
        ),
    }),
  ),
  words_to_avoid: z
    .array(z.string())
    .describe(
      "If there is bad news: up to 6 words or short phrases that would read badly to this person right now. Otherwise empty.",
    ),
});
export type ReasonAnswer = z.infer<typeof ReasonAnswer>;

export function reasonSystem(playbook: Playbook): string {
  return `You judge findings about a person before a sales rep writes to them. For each one, say whether it has anything to do with a problem we solve, and whether it would be decent to open an email with it. A real person will get an email on the strength of your answer, so be strict.

What we sell
${playbook.whatWeDo}

Problems we solve
${playbook.problems.map((p) => `- ${p.id}: ${p.name}. ${p.signs}`).join("\n")}

How to judge
- Go by the quote, not by the title. The title was written by someone who wanted it to matter.
- A finding with a headline instead of a quote comes from a page that couldn't be checked. It can't become the reason to write. Judge it all the same, because bad news calls for care.
- "names_it" needs the source itself to talk about the problem. A new job, a deal or good results are at most "makes_it_likely".
- "none" is a common and useful answer.
- "about" says whose story it is. Use "said_it" only for the person's own words.
- Anything built on someone's bad day is off limits, also when we could help with it. That includes job cuts, lawsuits, breaches, missed results, and trouble with controls or audits.`;
}

/** Quotes that were checked, and headlines from pages that couldn't be. */
export function worthJudging(findings: Finding[], proofs: Proof[]): Finding[] {
  return findings.filter(({ id }) => {
    const proof = proofs.find((p) => p.id === id);
    return proof?.ok || proof?.headline;
  });
}

export function reasonPrompt(
  person: Person,
  findings: Finding[],
  proofs: Proof[],
  today: Date,
): string {
  return `Today is ${today.toISOString().slice(0, 10)}.

Person: ${person.name}, ${jobOf(person, today)}

Findings
${findings
  .map((f) => {
    const headline = proofs.find((p) => p.id === f.id)?.headline;
    return `${f.id} (${origin(f)}, ${f.date ?? "no date"})
Title: ${f.title}
What happened: ${f.summary}
${headline ? `Headline: "${headline}"` : `Quote: "${f.quote}"`}`;
  })
  .join("\n\n")}`;
}

export function judge(
  findings: Finding[],
  proofs: Proof[],
  answer: ReasonAnswer,
  today: Date,
): Judgement[] {
  return findings
    .flatMap((finding): Judgement[] => {
      const label = answer.findings.find((l) => l.id === finding.id);
      const proof = proofs.find((p) => p.id === finding.id);
      const about = label?.about ?? finding.about;
      const link = label?.problem_id ? label.link : "none";
      const points = score(
        finding,
        { about, link },
        proof?.dateFrom !== "none",
        today,
      );
      const offLimits = label?.off_limits ?? null;
      const why = ruledOut(points, link, offLimits);
      // A headline counts when it's bad news, and for nothing else.
      if (!proof?.ok && !offLimits) return [];
      return [
        {
          id: finding.id,
          problemId: label?.problem_id ?? null,
          link,
          why: label?.why ?? "",
          offLimits,
          points,
          ruledOut: proof?.ok ? why : `${why}. Seen only as a headline`,
        },
      ];
    })
    .sort(byStrength);
}

export function pickReason(judgements: Judgement[]): Judgement | null {
  return judgements.find((j) => j.ruledOut === null) ?? null;
}

/** Bad news that is fresh enough to still hurt. There can be more than one piece of it. */
export function findCaution(
  findings: Finding[],
  judgements: Judgement[],
  answer: ReasonAnswer,
  today: Date,
): Caution | null {
  const recent = judgements.flatMap(({ id, offLimits }) => {
    const finding = findings.find((f) => f.id === id);
    const age = ageInDays(finding?.date ?? null, today);
    const fresh = age === null || age <= CAUTION_DAYS;
    return finding && offLimits && fresh ? [{ finding, offLimits }] : [];
  });
  if (recent.length === 0) return null;
  return {
    news: recent
      .map(({ finding: { id, title, date } }) => ({
        findingId: id,
        what: title,
        date,
      }))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
    avoid: [
      ...new Set([
        ...recent.flatMap(({ offLimits }) => WORDS_TO_AVOID[offLimits]),
        ...answer.words_to_avoid,
      ]),
    ],
  };
}

/** Why there will be no draft, and what the rep can do instead. */
export function explainNoDraft(
  person: Person,
  findings: Finding[],
  judgements: Judgement[],
  lookAgainOn: string,
): NoDraft {
  const best = judgements.find((j) => j.offLimits === null) ?? null;
  const onlyBadNews = judgements.length > 0 && best === null;

  if (onlyBadNews) {
    return {
      why: "bad_time",
      title: `Not a good time to write to ${person.firstName}`,
      text: `The only recent news is bad news, and an email now would look like we're using it.`,
      bestId: null,
      lookAgainOn,
    };
  }
  if (best === null) {
    return {
      why: "nothing_found",
      title: `No good reason to write to ${person.firstName} yet`,
      text:
        findings.length === 0
          ? "Nothing from the last 12 months is about this person, their team or a change at their company that touches what we do."
          : "Nothing that was found could be proven on its own page. If you can open one of those pages, paste its words below.",
      bestId: null,
      lookAgainOn,
    };
  }
  return {
    why: "too_weak",
    title: `No good reason to write to ${person.firstName} yet`,
    text: "Something was found, but nothing strong enough. A thin reason reads as an excuse to sell.",
    bestId: best.id,
    lookAgainOn,
  };
}
