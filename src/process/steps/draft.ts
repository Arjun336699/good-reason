import { z } from "zod";
import type { Playbook } from "@/playbook/types";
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
import { origin } from "./news";
import { hasStarted, jobOf } from "./person";

/**
 * Step 6. The draft. One Gemini call writes it, code checks it, and a second call reads
 * it cold, as the person who would get it. If either finds a problem, the writer gets one
 * more try. What is still wrong after that is shown to the rep, not hidden.
 */

const SentenceAnswer = z.object({
  text: z.string(),
  source: z
    .string()
    .nullable()
    .describe(
      "The id of the finding (F…) or proof point (P…) this sentence rests on. Null only if it states no fact, such as the closing question.",
    ),
});

export const DraftAnswer = z.object({
  subject: z.string().describe("2 to 6 words, lower case is fine"),
  sentences: z
    .array(SentenceAnswer)
    .describe(
      "The email body, one entry per sentence. No greeting, no sign-off.",
    ),
});
export type DraftAnswer = z.infer<typeof DraftAnswer>;

export function draftSystem(playbook: Playbook): string {
  return `You write the first email from ${playbook.sender.name} at ${playbook.company} to someone who has never heard from us. They get dozens of sales emails a week and delete whatever looks automatic. A colleague reads your draft before anything is sent.

What we do
${playbook.whatWeDo}

How we sound
${playbook.voice}

The email: 3 or 4 sentences, 50 to 80 words
1. Open with the reason. Name the specific thing, the way a well-informed person would mention it in conversation. State it as a fact about them. Don't say that you saw, read or noticed it, and don't praise it.
2. Say what that probably means for their work. This is the part that only someone who thought about them could write. It is a guess, so word it as one.
3. One sentence about us, resting on one proof point. Say no more than the proof point says.
4. End with one question they can answer in a line from their phone. Ask about their situation, not for a meeting.

Rules
- What you say about them has to be in the quotes. The note under a quote only helps you to understand it. Never add a number, a name or a customer.
- If they said it in public, you may name the place in a few words, as in "you told Fortune". Otherwise leave out how you know. Never sound as if you follow them around.
- Put the timing in only if it matters, and never call something "recent" that isn't.
- Short words, short sentences. No exclamation marks, no long dashes, no lists, no links.
- Never use these phrases: ${playbook.neverSay.join("; ")}.
- The subject line is what a colleague would type: a few plain words about their topic, not about us.`;
}

export type DraftBrief = {
  person: Person;
  reason: Finding;
  judgement: Judgement;
  /** Other proven findings the writer may use for context. */
  others: Finding[];
  caution: Caution | null;
  /** What the rep asked to change, with the version they were looking at. */
  request: { text: string; previous: Draft | null } | null;
  /** Everything the rep has asked for so far. It may hold facts that only they know. */
  requests: string[];
};

export function draftPrompt(
  brief: DraftBrief,
  playbook: Playbook,
  today: Date,
): string {
  const { person, reason, judgement, others, caution, request } = brief;
  const problem = playbook.problems.find((p) => p.id === judgement.problemId);
  const proofs = playbook.proofs.filter(
    (p) => !judgement.problemId || p.problemIds.includes(judgement.problemId),
  );
  const parts = [
    `Today is ${today.toISOString().slice(0, 10)}.`,
    `To: ${person.name}, ${jobOf(person, today)}`,
    hasStarted(person, today)
      ? ""
      : "They aren't in that job yet. Write about what is ahead of them, not about what they do there today.",
    `The reason to write\n${describe(reason, today)}\nWhy it matters to them: ${judgement.why}`,
    problem ? `The problem it touches: ${problem.name}` : "",
    others.length
      ? `Background you may lean on, but don't open with\n${others.map((f) => describe(f, today)).join("\n\n")}`
      : "",
    playbook.proofs.length
      ? `Proof points about us. Use one at most.\n${(proofs.length ? proofs : playbook.proofs).map((p) => `${p.id}: ${p.text}`).join("\n")}`
      : "We have no proof points. Say in one plain sentence what we do, and claim no results.",
    caution
      ? `Careful: ${caution.news.map((n) => n.what).join("; ")}. This is hard news for them. Don't mention it or hint at it, and don't use these words: ${caution.avoid.join(", ")}.`
      : "",
    request
      ? `The rep read the version below and asks: "${request.text}"\nDo what they ask, within the rules.\n${request.previous ? showDraft(request.previous) : ""}`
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

function describe(f: Finding, today: Date): string {
  return `${f.id} (${origin(f)}, ${describeAge(f.date, today)})
Quote: "${f.quote}"
Note: ${f.summary}`;
}

function showDraft(draft: Pick<Draft, "subject" | "sentences">): string {
  return `Subject: ${draft.subject}\n${draft.sentences.map((s) => s.text).join(" ")}`;
}

/** Null for anything that isn't a sentence. Gemini may still be writing the rest. */
export function toSentence(raw: unknown): Sentence | null {
  const { data } = SentenceAnswer.safeParse(raw);
  const text = data?.text.trim();
  return data && text ? { text, source: data.source?.trim() || null } : null;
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

export const ColdReadAnswer = z.object({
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
  goes_too_far: z
    .string()
    .nullable()
    .describe(
      "The claim that says more than its source, quoted, with the reason in one short sentence. Null if none.",
    ),
  to_fix: z
    .string()
    .nullable()
    .describe(
      "The one change that would help most, or null if it's fine to send",
    ),
});
export type ColdReadAnswer = z.infer<typeof ColdReadAnswer>;

export const coldReadSystem = `You are the person this email is addressed to. You don't know the sender. You read it between two meetings, on your phone, and you have seen a thousand sales emails.

Answer honestly, not kindly. Most cold emails could go to anyone. Then compare each claim with its source, as a careful colleague of the sender would. A claim goes too far if it is stronger, wider or more certain than the source. A guess about what the news means for your work is fine, as long as it is worded as a guess and you could nod at it.`;

export function coldReadPrompt(
  { person, reason, others, requests }: DraftBrief,
  draft: { subject: string; sentences: Sentence[] },
  playbook: Playbook,
  today: Date,
): string {
  const sources = new Map([
    ...[reason, ...others].map(
      (f) =>
        [
          f.id,
          `${f.about === "said_it" ? "your own words, " : ""}${origin(f)}, ${describeAge(f.date, today)}: "${f.quote}"`,
        ] as const,
    ),
    ...playbook.proofs.map(
      (p) =>
        [
          p.id,
          `what ${playbook.company} may say about itself: "${p.text}"`,
        ] as const,
    ),
  ]);
  const claims = draft.sentences.flatMap((s) => {
    const source = sources.get(s.source ?? "");
    return source ? [`- "${s.text}" rests on ${source}`] : [];
  });
  return `You are ${person.name}, ${jobOf(person, today)}.

Subject: ${draft.subject}

${greeting(person)}
${draft.sentences.map((s) => s.text).join(" ")}

What the claims rest on
${claims.join("\n")}${requests.map((text) => `\n- The sender asked for this change, and may know things first-hand: "${text}"`).join("")}`;
}

export function toColdRead(answer: ColdReadAnswer): ColdRead {
  return {
    couldGoToAnyone: answer.could_go_to_anyone,
    readsAs: answer.reads_as,
    toFix: answer.to_fix,
  };
}

export function coldReadChecks(answer: ColdReadAnswer): Check[] {
  const tone = {
    homework: null,
    sales: "It reads like a pitch.",
    automated: "It reads like a template.",
    flattery: "It reads like flattery.",
  }[answer.reads_as];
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
      ok: answer.goes_too_far === null,
      detail: answer.goes_too_far,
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
