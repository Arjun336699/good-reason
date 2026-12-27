import { ageInDays, dateIsOnPage } from "../rules/dates";
import {
  companyIsOnPage,
  isCalledByName,
  personIsOnPage,
} from "../rules/names";
import { MAX_AGE_DAYS } from "../rules/score";
import { quoteIsOnPage } from "../rules/text";
import type { Finding, Person, Proof } from "../types";
import type { Copied } from "./copy";

/**
 * Step 4. Is each quote really on the page it came from? Code decides, by comparing it word
 * for word with what a second reading copied from that page. For text the rep pasted, code
 * looks at the text itself. A quote that can't be found is dropped, however good it sounds,
 * and so is a namesake's page. Bad news that nobody can confirm still counts as a warning.
 * It is never a reason to write.
 *
 * An email may say "you said" on the strength of this. So the second reading also names
 * whoever says the words on the page, and that has to be this person. It names them for a
 * reporter's sentence too, so their own words need an "I" or a "we" as well.
 */
export function prove(
  finding: Finding,
  person: Person,
  /** What was copied from the page, or what the rep pasted. Null if nothing could be. */
  copied: Pick<Copied, "text" | "passages" | "fromGoogle"> | null,
  today: Date,
): Proof {
  if (copied === null) {
    return {
      ...drop(finding, "Nobody could open the page to check it"),
      unconfirmed: true,
    };
  }
  const { text, passages, fromGoogle } = copied;
  const saidIt = finding.about === "said_it";
  if (finding.url === null) {
    return quoteIsOnPage(finding.quote, text)
      ? {
          id: finding.id,
          ok: true,
          problem: null,
          dateFrom: "rep",
          // The rep knows whose words they pasted.
          ...(saidIt && { ownWords: true }),
        }
      : drop(finding, "These words aren't in the text you pasted");
  }

  if (!quoteIsOnPage(finding.quote, text)) {
    return {
      ...drop(
        finding,
        fromGoogle
          ? "The page didn't open, and Google doesn't show these words"
          : "These words aren't on the page",
      ),
      unconfirmed: true,
    };
  }

  const personal = saidIt || finding.about === "about_them";
  if (personal && !personIsOnPage(text, person)) {
    return drop(
      finding,
      `The page doesn't name ${person.name} at ${person.company}`,
    );
  }
  if (!personal && !companyIsOnPage(text, person)) {
    return drop(finding, `The page doesn't name ${person.company}`);
  }

  const age = ageInDays(finding.date, today);
  if (age !== null && age > MAX_AGE_DAYS) {
    return drop(finding, "Older than a year");
  }
  const dated = age !== null && age >= -1;
  // Many addresses hold the date, such as "/2026/12/08/".
  const dateFrom =
    dated && dateIsOnPage(finding.date, `${finding.url} ${text}`)
      ? "page"
      : "none";
  const theySayIt =
    saidIt &&
    passages.some(
      ({ text, said_by }) =>
        isCalledByName(said_by ?? "", person) &&
        quoteIsOnPage(finding.quote, text),
    );
  return {
    id: finding.id,
    ok: true,
    problem: null,
    dateFrom,
    ...(fromGoogle && { fromGoogle }),
    ...(theySayIt &&
      (IN_FIRST_PERSON.test(finding.quote)
        ? { ownWords: true }
        : { aboutThem: true })),
  };
}

/** Not "US", which is a country. */
export const IN_FIRST_PERSON = /\b(?:I|[Ww]e|[Mm]y|[Oo]ur|us|me)\b/;

function drop(finding: Finding, problem: string): Proof {
  return { id: finding.id, ok: false, problem, dateFrom: "none" };
}
