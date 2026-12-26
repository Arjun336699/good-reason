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

const MIN_QUOTE_WORDS = 4;
/** In letters. "…" may skip a sentence or two, but not tie together two ends of a page. */
const MOST_SKIPPED = 300;

/** True when every word of the quote is on the page, next to each other and in order. */
export function quoteIsOnPage(quote: string, page: string): boolean {
  const words = ` ${wordsOnly(page)} `;
  // A quote may skip words with "…". Each part must then be on the page, close together.
  const [first, ...rest] = quote
    .split(/\s*(?:\[?\.{3}\]?|\[?…\]?)\s*/)
    .map(wordsOnly)
    .filter(Boolean);
  if (!first) return false;
  if ([first, ...rest].join(" ").split(" ").length < MIN_QUOTE_WORDS) {
    return false;
  }

  const find = (part: string, from: number) => words.indexOf(` ${part} `, from);
  for (let at = find(first, 0); at !== -1; at = find(first, at + 1)) {
    let end = at + first.length + 1;
    const complete = rest.every((part) => {
      const next = find(part, end);
      if (next === -1 || next - end > MOST_SKIPPED) return false;
      end = next + part.length + 1;
      return true;
    });
    if (complete) return true;
  }
  return false;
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

/**
 * The opened page behind an address in Claude's answer. A redirect may have changed the
 * address, or Claude left out the "?id=5" at its end. Being generous here is safe, because
 * the quote still has to be on the page.
 */
export function findPage<P extends { url: string; askedFor: string }>(
  pages: P[],
  url: string,
): P | undefined {
  const key = pageKey(url);
  const [path] = key.split("?");
  const keys = (page: P) => [page.url, page.askedFor].map(pageKey);
  return (
    pages.find((page) => keys(page).includes(key)) ??
    pages.find((page) =>
      keys(page).some(
        (k) => k === path || (key === path && k.startsWith(`${path}?`)),
      ),
    )
  );
}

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
