import type { Playbook } from "@/playbook/types";
import type { Caution, Check, Finding, Person, Sentence } from "../types";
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
  playbook: Playbook;
  person: Person;
  caution: Caution | null;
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
  }
  return result("opening", label, problem);
}

function checkClaims({ sentences }: DraftText, context: DraftContext): Check {
  const label = "Every claim has a source";
  const { findings, playbook, person } = context;
  const texts = new Map<string, string>();
  for (const f of findings) {
    texts.set(
      f.id,
      [f.quote, f.summary, f.title, f.publisher, f.date].join(" "),
    );
  }
  for (const p of playbook.proofs) texts.set(p.id, `${p.text} ${p.quote}`);

  // Names and numbers may also come from what we know for certain.
  const known = [
    person.name,
    person.role,
    person.company,
    ...person.companyAliases,
    playbook.company,
    playbook.sender.name,
  ].join(" ");

  for (const { text, source } of sentences) {
    if (source === "rep") continue;
    if (source !== null && !texts.has(source)) {
      return result(
        "claims",
        label,
        `“${text}” points to a source that doesn't exist.`,
      );
    }
    // A sentence may lean on any finding or proof point the rep can see on the page.
    const evidence = `${[...texts.values()].join(" ")} ${known}`;
    const number = numbersIn(text).find(
      (n) => !numbersIn(evidence).includes(n),
    );
    if (number) {
      return result("claims", label, `“${number}” isn't in any source.`);
    }
    const name = namesIn(text).find(
      (n) => !` ${wordsOnly(evidence)} `.includes(` ${wordsOnly(n)} `),
    );
    if (name) return result("claims", label, `“${name}” isn't in any source.`);
  }
  if (!sentences.some((s) => s.source?.startsWith("F") || s.source === "rep")) {
    return result("claims", label, "No sentence is tied to a finding.");
  }
  return result("claims", label, null);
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

const NUMBER_WORDS: Record<string, string> = {
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
};

/** Every number in the text, with "six" and "6x" both read as 6. */
function numbersIn(text: string): string[] {
  const digits = text.match(/\d[\d,.]*/g) ?? [];
  const words = wordsOnly(text)
    .split(" ")
    .flatMap((word) => NUMBER_WORDS[word] ?? []);
  return [
    ...digits.map((d) => d.replace(/,/g, "").replace(/\.$/, "")),
    ...words,
  ];
}

const NOT_NAMES = new Set(
  "I I'm I've I'd I'll AI CFO CEO COO CTO CIO CRO VP SVP EVP AP AR ERP HR IT PR PRs M&A SOX AML KYC US UK EU Q1 Q2 Q3 Q4 January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday English American European British".split(
    " ",
  ),
);

/** Capitalised words that don't start a sentence: people, companies, products. */
function namesIn(sentence: string): string[] {
  const words = sentence.replace(/[“”"()]/g, "").split(/\s+/);
  const names: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) names.push(current.join(" "));
    current = [];
  };
  words.forEach((raw, index) => {
    const word = raw.replace(/[.,;:?!]+$/, "").replace(/[’']s$/, "");
    const isName =
      index > 0 &&
      /^\p{Lu}[\p{L}\p{N}&.-]+$/u.test(word) &&
      !NOT_NAMES.has(word);
    if (isName) current.push(word);
    if (!isName || raw !== word) flush();
  });
  flush();
  return names;
}
