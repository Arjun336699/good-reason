/** Small text tools. No AI here: this is the code that decides whether a quote is real. */

/** Turns markdown from a fetched page into the words a reader would see. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>\n]{1,200}>/g, " ")
    .replace(/[*_`#>|~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}%$€£]+/gu, " ")
    .trim();
}

const MIN_QUOTE_WORDS = 4;

/** True when every word of the quote is on the page, next to each other and in order. */
export function quoteIsOnPage(quote: string, page: string): boolean {
  const pageWords = ` ${wordsOnly(page)} `;
  // A quote may skip words with "…". Each part must then be on the page, in order.
  const parts = quote
    .split(/\s*(?:\[?\.{3}\]?|\[?…\]?)\s*/)
    .map(wordsOnly)
    .filter(Boolean);
  if (parts.length === 0) return false;
  if (parts.join(" ").split(" ").length < MIN_QUOTE_WORDS) return false;

  let from = 0;
  for (const part of parts) {
    const at = pageWords.indexOf(` ${part} `, from);
    if (at === -1) return false;
    from = at + part.length;
  }
  return true;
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
