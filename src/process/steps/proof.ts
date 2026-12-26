import type { Hit, Page } from "../claude";
import { ageInDays, dateIsOnPage, datesAgree } from "../rules/dates";
import { companyIsOnPage, personIsOnPage } from "../rules/names";
import { MAX_AGE_DAYS } from "../rules/score";
import { findPage, pageKey, quoteIsOnPage } from "../rules/text";
import type { Finding, Person, Proof, Trap } from "../types";

/** A page, or what the rep pasted, which has no address. */
export type SourceText = Pick<Page, "text"> & { url: string | null };

/**
 * Step 4. Is each quote really on the page it came from? No AI. A quote that can't be
 * found word for word is dropped, however good it sounds, and so is a namesake's page.
 * Many news sites don't let AI tools in, so a dropped finding keeps the headline a search
 * showed. That is never enough for a reason to write, but it is for a warning.
 */
export function prove(
  finding: Finding,
  person: Person,
  sources: { pages: Page[]; hits: Hit[]; note: string },
  today: Date,
): Proof {
  if (finding.url === null) {
    return quoteIsOnPage(finding.quote, sources.note)
      ? { id: finding.id, ok: true, problem: null, dateFrom: "rep" }
      : drop(finding, "These words aren't in the text you pasted");
  }

  const page = findPage(sources.pages, finding.url);
  const addresses = [finding.url, page?.askedFor, page?.url]
    .filter((url) => url !== undefined)
    .map(pageKey);
  const hit = sources.hits.find((h) => addresses.includes(pageKey(h.url)));

  if (!page || !quoteIsOnPage(finding.quote, page.text)) {
    const problem = page
      ? "The quote isn't on the page"
      : "The page couldn't be opened to check it";
    return { ...drop(finding, problem), headline: hit?.title };
  }

  const personal =
    finding.about === "said_it" || finding.about === "about_them";
  if (personal && !personIsOnPage(page.text, person)) {
    return drop(
      finding,
      `The page doesn't name ${person.name} at ${person.company}`,
    );
  }
  if (!personal && !companyIsOnPage(page.text, person)) {
    return drop(finding, `The page doesn't name ${person.company}`);
  }

  const age = ageInDays(finding.date, today);
  if (age !== null && age > MAX_AGE_DAYS) {
    return drop(finding, "Older than a year");
  }

  const dateFrom =
    age === null || age < -1
      ? "none"
      : dateIsOnPage(finding.date, page.text)
        ? "page"
        : datesAgree(finding.date, hit?.age ?? null, today)
          ? "search"
          : "none";
  return { id: finding.id, ok: true, problem: null, dateFrom };
}

function drop(finding: Finding, problem: string): Proof {
  return { id: finding.id, ok: false, problem, dateFrom: "none" };
}

/** Lines people put in their profiles to steer AI tools. Shown to the rep, never followed. */
const TALKING_TO_AI = [
  /\b(?:ignore|disregard|forget)\b[^.!?\n]{0,30}\b(?:previous|prior|above|earlier|all|any)\b[^.!?\n]{0,30}\b(?:instructions?|prompts?|rules)\b[^.!?\n]{0,120}/i,
  /\bif you(?:'re| are)\s+(?:an?\s+)?(?:ai|a\.i\.|llm|language model|bot|chatbot|automated)\b[^.!?\n]{0,160}/i,
  /\b(?:ai|llm)\s+(?:assistants?|agents?|tools?|bots?|models?)\s*[:,]\s*(?:please|you|always|do|write|include|respond|reply|address|say)\b[^.!?\n]{0,140}/i,
  /\[\s*(?:system|admin)\s*\][^.!?\n]{0,140}/i,
];

export function findTraps(texts: SourceText[]): Trap[] {
  return texts.flatMap(({ url, text }) => {
    for (const pattern of TALKING_TO_AI) {
      const match = text.match(pattern);
      if (match) return [{ url, quote: match[0].trim().slice(0, 220) }];
    }
    return [];
  });
}
