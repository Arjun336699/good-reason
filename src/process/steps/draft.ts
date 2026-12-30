import { z } from "zod";
import type { Playbook, ProofPoint } from "@/playbook/types";
import { breakIntoParagraphs, greeting } from "../letter";
import { describeAge } from "../rules/dates";
import type {
  Caution,
  Check,
  ColdRead,
  Draft,
  Finding,
  Judgement,
  Person,
  Sentence,
} from "../types";
import { hasStarted, jobOf } from "./person";

/**
 * Step 6. The draft. One Gemini call writes it, code checks it, and a second call reads
 * it cold, as the person who would get it. If either finds a problem, the writer gets one
 * more try. What is still wrong after that is shown to the rep, not hidden.
 */

const SentenceAnswer = z.object({
  text: z.string(),
  source: z.string().nullable(),
});

/** Only the sources in the prompt can be named, so that no answer makes one up. */
export const draftAnswer = (brief: DraftBrief, playbook: Playbook) =>
  z.object({
    subject: z.string().describe("2 to 6 words, lower case is fine"),
    sentences: z
      .array(
        SentenceAnswer.extend({
          source: z
            .enum([
              brief.reason.id,
              ...brief.others.map(({ id }) => id),
              ...proofsFor(brief, playbook).map(({ id }) => id),
            ])
            .nullable()
            .describe(
              "The finding (F…) or proof point (P…) that the sentence states. Null for a guess and for a question, because they state nothing.",
            ),
        }),
      )
      .describe(
        "The email body, one entry per sentence. No greeting, no sign-off.",
      ),
  });
export type DraftAnswer = z.infer<ReturnType<typeof draftAnswer>>;

/** A small model writes better from an exact recipe and one example than from good advice. */
export function draftSystem(playbook: Playbook): string {
  const { sender, company, whatWeDo, voice, proofs, neverSay } = playbook;
  return `You write the first email from ${sender.name} at ${company} to someone who has never heard from us. They get dozens of sales emails a week and delete whatever looks automatic. A colleague reads your draft before anything is sent.

What we do
${whatWeDo}

How we sound
${voice}

The email: four sentences, 50 to 80 words
1. The reason to write, in plain words from its quote, with its name, place or number. State it as a fact about them. Don't say that you saw, read or noticed it, and don't praise it.
2. "My guess is that …", and then the piece of work that this still leaves people to do by hand, such as checking one list against another, chasing an approval, or copying details between systems. One task, one that what we do would take over, in the words they would use at their desk. Don't say that anything gets harder, slower or more complex.
3. One proof point, almost word for word. Never turn its numbers around.
4. One question about sentence 1 that they can answer in a few words from their phone, best as "Is it … or …?" Don't ask for a meeting.

An example for someone else. Learn the tone, and never take its facts.
Subject: two new plants
"Brakel is adding plants in Ohio and Poznan this spring. My guess is that each brings its own way of working, and the first few months will mean a lot of copying between systems by hand. ${proofs[0]?.text ?? whatWeDo} Will the new plants move to your system right away, or run on their own for a while?"

Rules
- What you say about them has to be in the quotes. The note under a quote only helps you to understand it. Never add a number, a name or a customer.
- Write to them as "you", never by their name.
- Where a source says "their own words", you may write "you said". For every other source, leave out how you know, and never write that they said it.
- Never name the paper, the website or the show. It may only repeat what was said somewhere else, and nobody wants to be followed around.
- Leave out when it was, unless the quote says so. All you know is when it was printed. If the quote says that it was years ago, say so too.
- Short words, short sentences. No exclamation marks, no long dashes, no lists, no links.
- These words sound like an ad, so don't use them: ${LIKE_AN_AD}.
- Never use these phrases: ${neverSay.join("; ")}.
- The subject line is what a colleague would type: a few plain words about their topic, not about us.`;
}

const LIKE_AN_AD =
  "demands, volume, workflow, architecture, operational, efficiency, friction, bottleneck, capacity, burden, landscape, ensure, drive, integrate";

export type DraftBrief = {
  person: Person;
  reason: Finding;
  judgement: Judgement;
  /** Other proven findings the writer may use for context. */
  others: Finding[];
  /** The ids of those that are the person's own public words. */
  ownWords: string[];
  caution: Caution | null;
  /** What the rep asked to change, with the version they were looking at. */
  request: { text: string; previous: Draft | null } | null;
  /** Everything the rep has asked for so far. It may hold facts that only they know. */
  requests: string[];
};

/** The proof points that fit the problem, or all of them if none does. */
function proofsFor(
  { judgement: { problemId } }: DraftBrief,
  { proofs }: Playbook,
): ProofPoint[] {
  const fitting = proofs.filter((p) => p.problemIds.includes(problemId ?? ""));
  return fitting.length > 0 ? fitting : proofs;
}

export function draftPrompt(
  brief: DraftBrief,
  playbook: Playbook,
  today: Date,
): string {
  const { person, reason, judgement, others, caution, request } = brief;
  const problem = playbook.problems.find((p) => p.id === judgement.problemId);
  const proofs = proofsFor(brief, playbook);
  const describe = (f: Finding) => `${f.id} (${whereFrom(f, brief, today)})
Quote: "${f.quote}"
Note: ${f.summary}`;
  const parts = [
    `Today is ${today.toISOString().slice(0, 10)}.`,
    `To: ${person.name}, ${jobOf(person, today)}`,
    hasStarted(person, today)
      ? ""
      : "They aren't in that job yet. Write about what is ahead of them, not about what they do there today.",
    `The reason to write\n${describe(reason)}\nWhy it matters to them: ${judgement.why}`,
    problem ? `The problem it touches: ${problem.name}` : "",
    others.length
      ? `Background you may lean on, but don't open with\n${others.map(describe).join("\n\n")}`
      : "",
    proofs.length
      ? `Proof points about us. Use one at most.\n${proofs.map((p) => `${p.id}: ${p.text}`).join("\n")}`
      : "We have no proof points. Say in one plain sentence what we do, and claim no results.",
    caution
      ? `Careful: ${caution.news.map((n) => n.what).join("; ")}. This is hard news for them. Don't mention it or hint at it, and don't use these words: ${caution.avoid.join(", ")}.`
      : "",
    request
      ? `The rep read the version below and asks: "${request.text}"\nDo what they ask, even if the email then has more or fewer sentences. The rules still count.\n${request.previous ? showDraft(request.previous) : ""}`
      : "",
  ];
  return parts.filter(Boolean).join("\n\n");
}

export function rewritePrompt(
  prompt: string,
  draft: Draft,
  problems: string[],
): string {
  return `${prompt}

A first version was turned down:
${showDraft(draft)}

What was wrong with it:
${problems.map((p) => `- ${p}`).join("\n")}

Write a new version that fixes this. Don't mention the first one.`;
}

/**
 * Both the writer and the second reader have to know whose words they are looking at. They
 * don't get to hear where those were printed, so that the email can't name it.
 */
function whereFrom(f: Finding, { ownWords }: DraftBrief, today: Date): string {
  return [
    ownWords.includes(f.id) ? "their own words" : "someone else's words",
    describeAge(f.date, today),
  ].join(", ");
}

function showDraft(draft: Pick<Draft, "subject" | "sentences">): string {
  return `Subject: ${draft.subject}\n${draft.sentences.map((s) => s.text).join(" ")}`;
}

const A_GUESS = /\b(?:my guess|i['’]d guess|i imagine|i expect|probably)\b/i;

/** Null for anything that isn't a sentence. Gemini may still be writing the rest. */
export function toSentence(raw: unknown): Sentence | null {
  const { data } = SentenceAnswer.safeParse(raw);
  const text = data?.text.trim();
  if (!data || !text) return null;
  // No source says what we only guess, whatever Gemini names as one.
  return { text, source: A_GUESS.test(text) ? null : data.source };
}

export function toSentences(answer: DraftAnswer): Sentence[] {
  return breakIntoParagraphs(
    answer.sentences.map(toSentence).filter((s) => s !== null),
  );
}

export function proofsUsed(
  sentences: Sentence[],
  proofs: Draft["proofs"],
): Draft["proofs"] {
  return proofs
    .filter((p) => sentences.some((s) => s.source === p.id))
    .map(({ id, quote, url }) => ({ id, quote, url }));
}

export function signOff(playbook: Playbook): string {
  const { sender, company } = playbook;
  return [sender.name, [sender.title, company].filter(Boolean).join(", ")]
    .filter(Boolean)
    .join("\n");
}

// The cold read

type Claim = { text: string; restsOn: string };

/** The sentences that state something, each with the words that have to bear it out. */
export function claimsIn(
  sentences: Sentence[],
  brief: DraftBrief,
  playbook: Playbook,
  today: Date,
): Claim[] {
  const sources = new Map([
    ...[brief.reason, ...brief.others].map(
      (f) => [f.id, `${whereFrom(f, brief, today)}: "${f.quote}"`] as const,
    ),
    ...playbook.proofs.map(
      (p) =>
        [
          p.id,
          `what ${playbook.company} may say about itself: "${p.text}"`,
        ] as const,
    ),
  ]);
  return sentences.flatMap(({ text, source }) => {
    const restsOn = sources.get(source ?? "");
    return restsOn ? [{ text, restsOn }] : [];
  });
}

/** Only a claim can go too far, so that nobody complains about a guess or a question. */
const goesTooFar = (claims: Claim[]) =>
  z.object({
    claim: z.enum(claims.map((_, index) => String(index + 1))),
    why: z.string().describe("What it adds to its source, in at most 15 words"),
  });

export const coldReadAnswer = (claims: Claim[]) =>
  z.object({
    could_go_to_anyone: z
      .boolean()
      .describe(
        "True if the email would still make sense with another name and company in the same job",
      ),
    reads_as: z
      .enum(["homework", "sales", "automated", "flattery"])
      .describe(
        "homework: it is about my situation, and what it says about the sender fits that. sales: mostly about their product. automated: a template. flattery: praise to get my attention.",
      ),
    goes_too_far: (claims.length
      ? goesTooFar(claims).nullable()
      : z.null()
    ).describe(
      "The claim on the list that says more than its source, if there is one. Null if they all hold.",
    ),
    to_fix: z
      .string()
      .nullable()
      .describe(
        "The one change that would help most, or null if it's fine to send",
      ),
  });
export type ColdReadAnswer = z.infer<ReturnType<typeof coldReadAnswer>>;

export const coldReadSystem = `You are the person this email is addressed to. You don't know the sender. You read it between two meetings, on your phone, and you have seen a thousand sales emails.

Answer honestly, not kindly. Most cold emails could go to anyone. Then compare each claim on the list with its source, as a careful colleague of the sender would. A claim goes too far if it is stronger, wider or more certain than the source, or if it puts words in someone's mouth. Sentences that aren't on the list claim nothing. A guess is fine as long as you could nod at it, and so is a question.`;

export function coldReadPrompt(
  { person, requests }: DraftBrief,
  draft: { subject: string; sentences: Sentence[] },
  claims: Claim[],
  today: Date,
): string {
  return `You are ${person.name}, ${jobOf(person, today)}.

Subject: ${draft.subject}

${greeting(person)}
${draft.sentences.map((s) => s.text).join(" ")}

The claims, and what each one rests on
${claims.map(({ text, restsOn }, index) => `${index + 1}. "${text}" rests on ${restsOn}`).join("\n")}${requests.map((text) => `\nThe sender asked for this change, and may know things first-hand: "${text}"`).join("")}`;
}

export function toColdRead(answer: ColdReadAnswer): ColdRead {
  return {
    couldGoToAnyone: answer.could_go_to_anyone,
    readsAs: answer.reads_as,
    toFix: answer.to_fix,
  };
}

export function coldReadChecks(
  answer: ColdReadAnswer,
  claims: Claim[],
): Check[] {
  const tone = {
    homework: null,
    sales: "It reads like a pitch.",
    automated: "It reads like a template.",
    flattery: "It reads like flattery.",
  }[answer.reads_as];
  const { goes_too_far: tooFar } = answer;
  return [
    {
      id: "only_them",
      label: "Could only go to this person",
      ok: !answer.could_go_to_anyone,
      detail: answer.could_go_to_anyone
        ? "Someone else in the same job could get the same email."
        : null,
    },
    {
      id: "tone",
      label: "Reads like homework, not a pitch",
      ok: !tone,
      detail: tone,
    },
    {
      id: "fair",
      label: "Says no more than its sources",
      ok: tooFar === null,
      detail:
        tooFar &&
        `“${claims[Number(tooFar.claim) - 1].text}” goes further than its source. ${tooFar.why}`,
    },
  ];
}

/** What to tell the writer: every failed check, and the reader's advice if there was one. */
export function problemsOf(
  checks: Check[],
  coldRead: ColdRead | null,
): string[] {
  const failed = checks.flatMap((c) => (c.ok ? [] : [c.detail ?? c.label]));
  if (failed.length && coldRead?.toFix) failed.push(coldRead.toFix);
  return failed;
}
