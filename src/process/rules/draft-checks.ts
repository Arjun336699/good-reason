import type { Playbook } from "@/playbook/types";
import type { Caution, Check, Finding, Person, Sentence } from "../types";
import { evidenceFrom, missingFrom } from "./facts";
import { isCalledByName } from "./names";
import { countWords, wordsOnly } from "./text";

/**
 * The checks a draft must pass before a rep sees it. Plain code, so they give the same
 * answer every time. A failed check's detail goes back to the writer word for word.
 */
export const MAX_WORDS = 100;
export const MIN_WORDS = 30;
const MAX_SUBJECT_WORDS = 7;

export type DraftText = { subject: string; sentences: Sentence[] };

export type DraftContext = {
  reasonId: string;
  findings: Finding[];
  /** The ids of those that are the person's own public words. */
  ownWords: string[];
  playbook: Playbook;
  person: Person;
  caution: Caution | null;
  /** What the rep has asked to change. They may put in facts that only they know. */
  requests: string[];
};

export function checkDraft(draft: DraftText, context: DraftContext): Check[] {
  const checks = [
    checkOpening(draft, context),
    checkClaims(draft, context),
    checkLength(draft),
    checkQuestion(draft),
    checkPhrases(draft, context),
    checkSubject(draft),
  ];
  if (context.caution) checks.push(checkCaution(draft, context.caution));
  return checks;
}

function result(id: string, label: string, problem: string | null): Check {
  return { id, label, ok: problem === null, detail: problem };
}

function checkOpening({ sentences }: DraftText, context: DraftContext): Check {
  const first = sentences[0];
  const label = "Opens with them, not us";
  if (!first) return result("opening", label, "The draft is empty.");
  const us = wordsOnly(context.playbook.company);
  const words = ` ${wordsOnly(first.text)} `;
  let problem: string | null = null;
  if (/^(?:i|we|my|our|im|ive|were|weve)$/.test(words.trim().split(" ")[0])) {
    problem = "The first sentence starts with us. Start with them.";
  } else if (words.includes(` ${us} `)) {
    problem = `The first sentence mentions ${context.playbook.company}. Keep us out of it.`;
  } else if (first.source !== context.reasonId && first.source !== "rep") {
    problem = "The first sentence isn't about the chosen reason.";
  } else if (
    sentences.some(
      ({ text, source }) =>
        source !== "rep" && isCalledByName(text, context.person),
    )
  ) {
    problem = "It calls them by their name. Write to them as “you”.";
  }
  return result("opening", label, problem);
}

const SAID =
  "told|said|mentioned|wrote|explained|shared|described|talked|spoke";
const THEY_SAID_SO = new RegExp(
  `\\byou(?:['’]ve| have)?(?: \\p{L}+ly)? (?:${SAID})\\b`,
  "iu",
);
/** Told as if it were new, a win from years ago sounds like a mistake. */
const YEARS_AGO = /\b(?:years|decades) (?:ago|before|earlier)\b/i;
const SAYS_WHEN = /\b(?:ago|before|earlier|back (?:in|when)|(?:19|20)\d\d)\b/i;
const MONTH_OR_YEAR =
  /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|(?:19|20)\d\d)\b/g;
/** The rep may know of a talk that nobody else heard. */
const REP_WAS_THERE = new RegExp(`\\b(?:${SAID}|met)\\b`, "i");

function checkClaims({ sentences }: DraftText, context: DraftContext): Check {
  const label = "Every claim has a source";
  const { findings, ownWords, playbook, person, requests } = context;
  // Only the quote is proven. The title and the summary are Gemini's own words, and a page
  // may only pass on what was said somewhere else, so it isn't named either.
  const sources = new Map([
    ...findings.map((f) => [f.id, `${f.quote}\n${f.date}`] as const),
    ...playbook.proofs.map((p) => [p.id, `${p.text}\n${p.quote}`] as const),
  ]);
  // A sentence may lean on any source the rep can see, and on what we know for certain.
  const evidence = evidenceFrom([
    ...sources.values(),
    ...requests,
    person.name,
    person.role,
    person.company,
    ...person.companyAliases,
    playbook.company,
    playbook.sender.name,
  ]);
  const repWasThere = requests.some((text) => REP_WAS_THERE.test(text));

  for (const { text, source } of sentences) {
    if (source === "rep") continue;
    if (source !== null && !sources.has(source)) {
      return result(
        "claims",
        label,
        `“${text}” points to a source that doesn't exist.`,
      );
    }
    const missing = missingFrom(evidence, text);
    if (missing) {
      return result("claims", label, `“${missing}” isn't in any source.`);
    }
    const saidSo =
      repWasThere ||
      (source?.startsWith("F")
        ? ownWords.includes(source)
        : ownWords.length > 0);
    const [says] = text.match(THEY_SAID_SO) ?? [];
    if (says && !saidSo) {
      return result(
        "claims",
        label,
        `“${says}” isn't true. These aren't their own words, so say what happened instead.`,
      );
    }
    const quote = findings.find(({ id }) => id === source)?.quote ?? "";
    const date = quote && !says && dateMissingFrom([quote, ...requests], text);
    if (date) {
      return result(
        "claims",
        label,
        `The quote doesn't say that it was in ${date}. That is only when it was printed, so leave it out.`,
      );
    }
    if (YEARS_AGO.test(quote) && !SAYS_WHEN.test(text)) {
      return result(
        "claims",
        label,
        `“${text}” sounds new. The quote says that it was years ago, so say that too.`,
      );
    }
  }
  if (!sentences.some((s) => s.source?.startsWith("F") || s.source === "rep")) {
    return result("claims", label, "No sentence is tied to a finding.");
  }
  return result("claims", label, null);
}

/** The first month or year that none of the texts has. "Nov." will do for "November". */
function dateMissingFrom(texts: string[], sentence: string): string | null {
  const known = texts.join("\n");
  const missing = sentence
    .match(MONTH_OR_YEAR)
    ?.find(
      (word) => !known.includes(/\d/.test(word) ? word : word.slice(0, 3)),
    );
  return missing ?? null;
}

function checkLength({ sentences }: DraftText): Check {
  const words = countWords(sentences.map((s) => s.text).join(" "));
  const label = `${words} words`;
  if (words > MAX_WORDS) {
    return result("length", label, `${words} words. The most is ${MAX_WORDS}.`);
  }
  if (words < MIN_WORDS) {
    return result(
      "length",
      label,
      `${words} words is too short to say why we write.`,
    );
  }
  return result("length", label, null);
}

function checkQuestion({ sentences }: DraftText): Check {
  const label = "Ends with one question";
  const questions = sentences.filter((s) => s.text.includes("?")).length;
  const marks =
    sentences
      .map((s) => s.text)
      .join("")
      .split("?").length - 1;
  let problem: string | null = null;
  if (marks === 0) problem = "There is no question to answer.";
  else if (questions > 1 || marks > 1)
    problem = "There is more than one question.";
  else if (!sentences.at(-1)?.text.trim().endsWith("?")) {
    problem = "The question isn't at the end.";
  }
  return result("question", label, problem);
}

function checkPhrases(
  { subject, sentences }: DraftText,
  context: DraftContext,
): Check {
  const label = "No worn-out phrases";
  const text = ` ${wordsOnly([subject, ...sentences.map((s) => s.text)].join(" "))} `;
  const phrase = context.playbook.neverSay.find((p) => {
    const words = wordsOnly(p);
    return words !== "" && text.includes(` ${words} `);
  });
  if (phrase)
    return result("phrases", label, `“${phrase}” is on the never-say list.`);
  if (sentences.some((s) => s.text.includes("!")) || subject.includes("!")) {
    return result("phrases", label, "Take out the exclamation mark.");
  }
  if (sentences.some((s) => s.text.includes("—"))) {
    return result(
      "phrases",
      label,
      "Take out the long dash. People rarely type it.",
    );
  }
  return result("phrases", label, null);
}

function checkSubject({ subject }: DraftText): Check {
  const label = "Subject line sounds like a person";
  const words = countWords(subject);
  let problem: string | null = null;
  if (words === 0) problem = "The subject line is empty.";
  else if (words > MAX_SUBJECT_WORDS) {
    problem = `The subject line has ${words} words. The most is ${MAX_SUBJECT_WORDS}.`;
  } else if (/^\s*(?:re|fw|fwd)\s*:/i.test(subject)) {
    problem = "The subject line pretends to be a reply.";
  } else if (/[?!%$€£]/.test(subject)) {
    problem =
      "The subject line has a question mark, exclamation mark or money sign.";
  }
  return result("subject", label, problem);
}

function checkCaution(
  { subject, sentences }: DraftText,
  caution: Caution,
): Check {
  const label = "Stays off the bad news";
  const text = ` ${wordsOnly([subject, ...sentences.map((s) => s.text)].join(" "))} `;
  // Most entries are word beginnings, so "efficien" also catches "efficiency".
  const word = caution.avoid.find((w) => {
    const words = wordsOnly(w);
    return words !== "" && text.includes(` ${words}`);
  });
  return result(
    "caution",
    label,
    word ? `“${word}” is a bad word to use right after the news.` : null,
  );
}
