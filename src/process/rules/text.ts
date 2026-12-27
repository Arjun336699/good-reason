/** Small text tools. No AI here: this is the code that decides whether a quote is real. */

/** Soft hyphens and the like. They sit inside words, and nobody sees them. */
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;

const ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  nbsp: " ",
  shy: "",
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,5})|#x([\da-f]{1,5})|([a-z]{2,6}));/gi,
    (whole, decimal, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? whole;
      return String.fromCodePoint(
        decimal ? Number(decimal) : Number.parseInt(hex, 16),
      );
    },
  );
}

/** Turns markdown from a fetched page into the words a reader would see. */
export function plainText(markdown: string): string {
  return (
    decodeEntities(markdown)
      .replace(INVISIBLE, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>\n]{1,200}>/g, " ")
      // Markdown puts a "\\" before some signs. "**W**e" is a big first letter.
      .replace(/\\(?=[^\p{L}\p{N}\s])/gu, "")
      .replace(/(^|\s)[*_]{1,3}(\p{Lu})[*_]{1,3}(?=\p{Ll})/gu, "$1$2")
      .replace(/[*_`#>|~]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * Only the words, in order: lower case, no accents, no punctuation. "Don't" and "don’t"
 * become the same thing, so a quote can't fail because a page uses curly quotes.
 */
export function wordsOnly(text: string): string {
  return plainText(text)
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/['’‘`´ʼ′]/g, "")
    .replace(/[^\p{L}\p{N}%$€£]+/gu, " ")
    .trim();
}

/** "Allstate's" becomes "Allstate". So does "Macy's", so whoever looks for a name tries both. */
export const withoutOwner = (text: string) => text.replace(/['’]s\b/g, "");

/** Where a quote skips words. */
const GAP = /\s*(?:\[?\.{3}\]?|\[?…\]?)\s*/;

/** Its first words: enough to find the place on a page, too few to tell what comes next. */
export function openingOf(quote: string): string {
  const most = Math.min(4, Math.ceil(countWords(quote) / 2));
  const start = quote.split(GAP).find((part) => countWords(part) > 0) ?? "";
  return start
    .replace(/^[\s"“”'‘’]+/, "")
    .split(/\s+/)
    .slice(0, most)
    .join(" ");
}

const MIN_QUOTE_WORDS = 4;
/** In letters. "…" may skip a sentence or two, but not tie together two ends of a page. */
const MOST_SKIPPED = 300;
/** Room for “, she told the audience.” between two sentences. Few mark that with "…". */
const WHO_SAID_IT = 60;
const NEXT_SENTENCE = /(?<=[.!?,]["”'’]?)\s+(?=["“'‘]?\p{Lu})/u;

/** The words of a quote in pieces, each with how much of the page may lie before it. */
function piecesOf(quote: string): { words: string; skips: number }[] {
  return quote
    .split(GAP)
    .flatMap((part) =>
      part.split(NEXT_SENTENCE).map((sentence, index) => ({
        words: wordsOnly(sentence),
        skips: index === 0 ? MOST_SKIPPED : WHO_SAID_IT,
      })),
    )
    .filter(({ words }) => words);
}

/** An editor explains a word, as in "our NRV [net realizable value] calculation". */
const NOTE = /\[(?=[^[\]]*\p{L})[^[\]]{1,200}\](?!\()/gu;

/**
 * True when every word of the quote is on the page, next to each other and in order. It may
 * leave out an editor's notes, because nobody said those.
 */
export function quoteIsOnPage(quote: string, page: string): boolean {
  const [said, shown] = [quote, page].map((text) => text.replace(NOTE, " "));
  return isWithin(quote, page) || isWithin(said, shown);
}

function isWithin(quote: string, page: string): boolean {
  const text = ` ${wordsOnly(page)} `;
  const [first, ...rest] = piecesOf(quote);
  if (!first) return false;
  const all = [first, ...rest].map(({ words }) => words).join(" ");
  if (all.split(" ").length < MIN_QUOTE_WORDS) return false;

  const find = (words: string, from: number) =>
    text.indexOf(` ${words} `, from);
  for (
    let at = find(first.words, 0);
    at !== -1;
    at = find(first.words, at + 1)
  ) {
    let end = at + first.words.length + 1;
    const complete = rest.every(({ words, skips }) => {
      const next = find(words, end);
      if (next === -1 || next - end > skips) return false;
      end = next + words.length + 1;
      return true;
    });
    if (complete) return true;
  }
  return false;
}

/** True where a quote skips something, and also where it may skip a sentence without a word. */
export const mayLeaveOut = (quote: string) =>
  GAP.test(quote) || NEXT_SENTENCE.test(quote);

/**
 * Gemini now and then leaves out a sentence in the middle of a quote and doesn't say so. If
 * all the rest is on the page, this puts "…" in its place. Any other quote stays as it is.
 */
export function markSkipped(quote: string, page: string): string {
  if (quoteIsOnPage(quote, page)) return quote;
  const sentences = quote.split(NEXT_SENTENCE);
  const join = (marks: boolean[]) =>
    sentences.reduce((a, b, i) => `${a} ${marks[i] ? "… " : ""}${b}`);
  const marks = sentences.map(() => true);
  if (!quoteIsOnPage(join(marks), page)) return quote;
  // Only where the page needs it.
  for (const i of marks.keys()) {
    marks[i] = false;
    marks[i] = !quoteIsOnPage(join(marks), page);
  }
  return join(marks);
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/** Splits an email body into sentences without breaking on "U.S." or "3.5". */
export function splitSentences(text: string): string[] {
  const parts: string[] = [];
  for (const line of text.split(/\n+/)) {
    let current = "";
    for (const piece of line.split(
      /(?<=[.!?]["”’)]?)\s+(?=["“‘(]?[\p{Lu}\p{N}])/u,
    )) {
      current = current ? `${current} ${piece}` : piece;
      const abbreviation =
        /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|St|Inc|Ltd|Co|Corp|No|vs|e\.g|i\.e)|\b\p{Lu})\.$/u;
      if (!abbreviation.test(current)) {
        parts.push(current.trim());
        current = "";
      }
    }
    if (current.trim()) parts.push(current.trim());
  }
  return parts.filter(Boolean);
}

/** A link that scrolls to the quote on the page and marks it, in browsers that can. */
export function linkToQuote(url: string, quote: string | null): string {
  if (!quote) return url;
  const words = plainText(quote)
    .split(/\s*(?:\.{3}|…)\s*/)[0]
    .replace(/^[“"'‘]+|[”"'’]+$/g, "")
    .split(" ")
    .filter(Boolean);
  if (words.length === 0) return url;
  const encode = (part: string[]) =>
    encodeURIComponent(part.join(" ")).replace(/-/g, "%2D");
  const fragment =
    words.length <= 8
      ? encode(words)
      : `${encode(words.slice(0, 4))},${encode(words.slice(-4))}`;
  return `${url.split("#")[0]}#:~:text=${fragment}`;
}

/** Links on screen come from an AI's answer, so anything but a web address is left out. */
export function webAddress(url: string): string | null {
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** What to call a page on screen. Google's own links don't show where they lead. */
export function siteOf(url: string, name = "the page"): string {
  const host = hostOf(url);
  return host === "vertexaisearch.cloud.google.com" || isSearch(url)
    ? name
    : host;
}

const SEARCH = "https://www.google.com/search?q=";

/** Leads to a page whose own address nobody knows. */
export const searchFor = (words: string) =>
  `${SEARCH}${encodeURIComponent(words)}`;

export const isSearch = (url: string) => url.startsWith(SEARCH);

export const isPicture = (url: string) =>
  /\.(?:jpe?g|png|webp|gif|svg)(?:$|[?#])/i.test(url);

/** Same page, whatever the protocol, "www." or trailing slash. */
export function pageKey(url: string): string {
  try {
    const { hostname, pathname, search } = new URL(url);
    const query = search
      .replace(/^\?/, "")
      .split("&")
      .filter((part) => part && !/^(utm_|fbclid|gclid)/.test(part))
      .sort()
      .join("&");
    return `${hostname.replace(/^www\./, "")}${pathname.replace(/\/+$/, "")}${query ? `?${query}` : ""}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}
