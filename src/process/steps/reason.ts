import { z } from "zod";
import type { Playbook, Problem } from "@/playbook/types";
import { ageInDays } from "../rules/dates";
import { companyIsOnPage, isCalledByName } from "../rules/names";
import { byStrength, CAUTION_DAYS, ruledOut, score } from "../rules/score";
import { badNewsIn, WORDS_TO_AVOID } from "../rules/sensitive";
import { wordsOnly } from "../rules/text";
import { talksAbout } from "../rules/topics";
import type {
  About,
  Caution,
  Finding,
  Judgement,
  Link,
  NoDraft,
  Person,
  Proof,
} from "../types";
import { AboutAnswer, origin, WhenAnswer } from "./news";
import { hasStarted, jobOf } from "./person";

/**
 * Step 5. Which finding is a good reason to write? Gemini says what each one is about, and
 * points to the words that show it. It never sees a score. Code holds those labels against
 * the quote, turns them into points and picks.
 */

const NO_PROBLEM = "none";

const Label = z.object({
  bad_news: z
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
    .describe("Set if opening a sales email with this would be in bad taste"),
  about: AboutAnswer,
  when: WhenAnswer,
  problem_id: z.string(),
  words: z
    .string()
    .nullable()
    .describe(
      "The words in the quote that name this problem, or the work it is about, copied letter by letter. Null if the quote doesn't talk about it.",
    ),
  event: z
    .enum([
      "new_job",
      "acquisition",
      "expansion",
      "reorganisation",
      "new_system",
      "hiring",
    ])
    .nullable()
    .describe(
      "What happened at this person's company, if it is one of these. Null for anything else, such as results, awards, share buybacks, sponsorships, or news of another company.",
    ),
  why: z
    .string()
    .describe(
      "For the rep: why this matters to this person now, in at most 20 plain words",
    ),
});
type Label = z.infer<typeof Label>;

/** The schema asks for each finding by its id, so that no answer can leave one out. */
export function reasonAnswer(findings: Finding[], { problems }: Playbook) {
  const ours = Label.extend({
    problem_id: z
      .enum([...problems.map(({ id }) => id), NO_PROBLEM])
      .describe(`The one problem we solve that it touches, or "${NO_PROBLEM}"`),
  });
  return z.object({
    findings: z.object(
      Object.fromEntries(findings.map(({ id }) => [id, ours])),
    ),
    words_to_avoid: z
      .array(z.string())
      .describe(
        "If there is bad news: up to 6 words or short phrases that would read badly to this person right now. Otherwise empty.",
      ),
  });
}
export type ReasonAnswer = {
  findings: Record<string, Label>;
  words_to_avoid: string[];
};

export function reasonSystem(playbook: Playbook): string {
  return `You judge findings about a person before a sales rep writes to them. For each one, say whether it has anything to do with a problem we solve, and whether it would be decent to open an email with it. A real person will get an email on the strength of your answer, so be strict.

What we sell
${playbook.whatWeDo}

Problems we solve
${playbook.problems.map((p) => `- ${p.id}: ${p.name}. ${p.signs}`).join("\n")}

How to judge
- Go by the quote, not by the title. The title was written by someone who wanted it to matter.
- A new interview can hold an old story. Nobody can write to them today about how things were years ago.
- "Not confirmed" means that nobody could check those words. Such a finding can't become the reason to write. Judge it all the same, because bad news calls for care.
- Anything built on someone's bad day is bad news, also when we could help with it. That includes job cuts, lawsuits, breaches, missed results, and trouble with controls or audits.
- Many findings touch no problem of ours. Saying so is a useful answer.
- "about" says whose story it is, whoever tells it.`;
}

/** Everything proven, and what nobody could confirm, because it may be bad news. */
export function worthJudging(findings: Finding[], proofs: Proof[]): Finding[] {
  return findings.filter(({ id }) => {
    const proof = proofs.find((p) => p.id === id);
    return proof?.ok || proof?.unconfirmed;
  });
}

export function reasonPrompt(
  person: Person,
  findings: Finding[],
  proofs: Proof[],
  today: Date,
): string {
  const since =
    person.since && hasStarted(person, today) ? `, since ${person.since}` : "";
  return `Today is ${today.toISOString().slice(0, 10)}.

Person: ${person.name}, ${jobOf(person, today)}${since}

Findings
${findings
  .map((f) => {
    const { ok: proven, ownWords } = proofs.find((p) => p.id === f.id) ?? {};
    return `${f.id} (${ownWords ? "their own words, " : ""}${origin(f)}, ${f.date ?? "no date"})
Title: ${f.title}
What happened: ${f.summary}
${proven ? "Quote" : "Not confirmed"}: "${f.quote}"`;
  })
  .join("\n\n")}`;
}

/** Whose story it is. Whoever is called by name in a quote isn't the one who says it. */
function storyOf(
  { about, quote }: Finding,
  proof: Proof | undefined,
  label: Label,
  who: Person,
): About {
  if (isCalledByName(quote, who) || proof?.aboutThem) return "about_them";
  if (proof?.ownWords) return "said_it";
  return [about, label.about].includes("their_company")
    ? "their_company"
    : "their_team";
}

/** How a finding is tied to a problem we solve. Gemini's word for it isn't enough. */
function linkOf(
  { quote }: Finding,
  { problem_id, words, event }: Label,
  problems: Problem[],
): Link {
  const problem = problems.find(({ id }) => id === problem_id);
  if (!problem) return "none";
  const named = wordsOnly(words ?? "");
  const isInQuote = named && ` ${wordsOnly(quote)} `.includes(` ${named} `);
  if (isInQuote && talksAbout(quote, problem)) return "names_it";
  return event ? "makes_it_likely" : "none";
}

/** "The company" can be any company. Only the rep's own text and job ads may stay that vague. */
const saysWho = (
  { url, quote }: Finding,
  { event }: Label,
  story: About,
  who: Person,
) =>
  url === null ||
  event === "hiring" ||
  story === "said_it" ||
  story === "about_them" ||
  companyIsOnPage(quote, who);

export function judge(
  findings: Finding[],
  proofs: Proof[],
  answer: ReasonAnswer,
  { who, playbook, today }: { who: Person; playbook: Playbook; today: Date },
): Judgement[] {
  return findings
    .flatMap((finding): Judgement[] => {
      const { id, title, quote } = finding;
      const proof = proofs.find((p) => p.id === id);
      const label = answer.findings[id];
      const about = storyOf(finding, proof, label, who);
      const link = linkOf(finding, label, playbook.problems);
      const offLimits = label.bad_news ?? badNewsIn(`${title}. ${quote}`);
      const longAgo = label.when === "earlier";
      // Without proof, a finding counts when it's bad news, and for nothing else.
      if (!proof?.ok && !offLimits) return [];
      const points = score(
        finding,
        { about, link },
        proof?.dateFrom !== "none",
        today,
      );
      const problem = ruledOut(points, {
        link,
        offLimits,
        saysWho: saysWho(finding, label, about, who),
        longAgo,
      });
      return [
        {
          id,
          problemId: label.problem_id === NO_PROBLEM ? null : label.problem_id,
          link,
          why: label.why,
          offLimits,
          ...(longAgo && { longAgo }),
          points,
          ruledOut: proof?.ok ? problem : `${problem}. Nobody could confirm it`,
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
