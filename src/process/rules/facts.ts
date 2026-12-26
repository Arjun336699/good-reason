import { wordsOnly } from "./text";

/** What a sentence claims that code can look up: its figures and its names. */

const COUNTS = new Map([
  ..."one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ")
    .map((word, index) => [word, index + 1] as const),
  ..."twenty thirty forty fifty sixty seventy eighty ninety"
    .split(" ")
    .map((word, index) => [word, (index + 2) * 10] as const),
]);

const TIMES = new Map([
  ["dozen", 12],
  ["hundred", 100],
  ["thousand", 1e3],
  ["million", 1e6],
  ["billion", 1e9],
  ["trillion", 1e12],
  ["k", 1e3],
  ["m", 1e6],
  ["mn", 1e6],
  ["b", 1e9],
  ["bn", 1e9],
]);

export type Figure = { value: number; text: string };

/** Every figure with its value, so that "9,000", "9k" and "nine thousand" are the same. */
export function figuresIn(text: string): Figure[] {
  const figures: Figure[] = [];
  let words: string[] = [];
  let sum = 0;
  let part = 0;
  /** What may still join the figure: "five" after "twenty", or anything after "hundred". */
  let open = null as "ones" | "any" | null;

  const end = () => {
    // "One" on its own is hardly ever a count: "one question", "which one".
    if (words.length > 0 && words.join() !== "one") {
      const value = Number((sum + part).toPrecision(12));
      figures.push({ value, text: words.join(" ") });
    }
    words = [];
    sum = 0;
    part = 0;
    open = null;
  };
  const multiply = (by: number) => {
    part = (part || 1) * by;
    if (by >= 1000) {
      sum += part;
      part = 0;
    }
    open = "any";
  };

  for (const token of text.split(/[\s/\u2010-\u2015-]+/)) {
    const word = token
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
      .toLowerCase();
    const digits = word.match(/^(\d[\d,]*(?:\.\d+)?)([a-z]{0,2})$/);
    const count = COUNTS.get(word);
    const times = TIMES.get(word);

    if (digits) {
      end();
      words = [word];
      part = Number(digits[1].replace(/,/g, ""));
      const by = TIMES.get(digits[2]);
      if (by) multiply(by);
    } else if (count) {
      if (!(open === "any" || (open === "ones" && count < 10))) end();
      words.push(word);
      part += count;
      open = count >= 20 ? "ones" : null;
    } else if (times && (words.length > 0 || word.length > 2)) {
      words.push(word);
      multiply(times);
    } else if (!(word === "and" && words.at(-1) === "hundred")) {
      end();
    }
  }
  end();
  return figures;
}

/** Words with a capital letter that anyone in finance may use without a source. */
const COMMON = new Set(
  "I I'm I've I'd I'll OK AI CFO CEO COO CTO CIO CRO CAO VP SVP EVP AP AR GL PO PR FP&A P&L ERP CRM HR IT PDF KPI SKU FX VAT M&A SOX GAAP IFRS AML KYC US UK EU Q1 Q2 Q3 Q4 January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday English American European British".split(
    " ",
  ),
);

/** Capitalised words that don't start the sentence: people, companies, products, places. */
export function namesIn(sentence: string): string[] {
  const names: string[] = [];
  let current: string[] = [];
  const end = () => {
    if (current.length) names.push(current.join(" "));
    current = [];
  };
  sentence
    .replace(/[“”"()]/g, "")
    .split(/\s+/)
    .forEach((raw, index) => {
      const word = raw.replace(/[.,;:?!]+$/, "").replace(/['’]s$/, "");
      const one = word.replace(/(?<=\p{Lu}{2})s$/u, "");
      const isName =
        index > 0 && /^\p{Lu}[\p{L}\p{N}&.-]+$/u.test(word) && !COMMON.has(one);
      if (isName) current.push(word);
      if (!isName || raw !== word) end();
    });
  end();
  return names;
}

export type Evidence = { figures: Set<number>; words: string };

export function evidenceFrom(texts: string[]): Evidence {
  const text = texts.join("\n");
  return {
    figures: new Set(figuresIn(text).map((figure) => figure.value)),
    // The second time without "'s", because "Macy's" and "Allstate's" look alike.
    words: ` ${wordsOnly(text)} ${wordsOnly(text.replace(/['’]s\b/g, ""))} `,
  };
}

/** "Two weeks ago" is about the date, which the second reader looks at. */
const HOW_LONG_AGO = /\b[\p{L}\d]+ (?:days?|weeks?|months?|years?) ago\b/giu;

/** The first figure or name in the sentence that the evidence doesn't have. */
export function missingFrom(
  evidence: Evidence,
  sentence: string,
): string | null {
  const figure = figuresIn(sentence.replace(HOW_LONG_AGO, " ")).find(
    ({ value }) => !evidence.figures.has(value),
  );
  const name = namesIn(sentence).find(
    (name) => !evidence.words.includes(` ${wordsOnly(name)} `),
  );
  return figure?.text ?? name ?? null;
}
