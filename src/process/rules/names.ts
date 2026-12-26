import { withoutOwner, wordsOnly } from "./text";

const LEGAL_ENDINGS =
  /\b(?:incorporated|inc|corporation|corp|company|co|limited|ltd|llc|llp|lp|plc|gmbh|ag|sa|nv|bv|ab|as|oy|spa|srl|pty|pvt|private|holdings?|group|the)\b/g;

/** "The Coca-Cola Company" and "Coca-Cola Co." both become "coca cola". */
export function companyKey(name: string): string {
  const words = wordsOnly(name);
  const short = words.replace(LEGAL_ENDINGS, " ").replace(/\s+/g, " ").trim();
  return short || words;
}

export function sameCompany(a: string, b: string): boolean {
  const [x, y] = [companyKey(a), companyKey(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  // "Coca-Cola" and "Coca-Cola Europacific Partners" are two companies, but
  // "Levi Strauss" and "Levi Strauss Americas" on a contact list usually are not.
  // Only the exact short name counts here. The AI step reports other spellings.
  return x.replace(/ /g, "") === y.replace(/ /g, "");
}

const TITLES = /^(?:mr|mrs|ms|miss|mx|dr|prof|sir|dame|lord|lady)\s+/;
const AFTER_A_NAME = /(?:\s+(?:jr|sr|ii|iii|iv|ph ?d|cpa|cfa|mba))+$/;

export function nameKey(name: string): string {
  return wordsOnly(name).replace(TITLES, "").replace(AFTER_A_NAME, "");
}

/** Same person's name, allowing a missing middle name or initial. */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).split(" "), nameKey(b).split(" ")];
  if (x.join(" ") === y.join(" ")) return true;
  if (x.length < 2 || y.length < 2) return false;
  return x[0] === y[0] && x.at(-1) === y.at(-1);
}

/** "Dave Reyes" and "David Reyes" could be one person. Good enough to ask, not to be sure. */
export function couldBeSameName(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).split(" "), nameKey(b).split(" ")];
  return x[0][0] === y[0][0] && x.at(-1) === y.at(-1);
}

/** "Macy's" is a name with an "'s" in it, and "Allstate's" is one without. */
function has(text: string, name: string): boolean {
  return (
    name.length > 0 &&
    [text, withoutOwner(text)].some((version) =>
      ` ${wordsOnly(version)} `.includes(` ${name} `),
    )
  );
}

const lastNameOf = (name: string) => nameKey(name).split(" ").at(-1) ?? "";

/** By last name, the way papers write about people. Michael Dell of Dell needs both names. */
export function isCalledByName(
  text: string,
  { name, company }: { name: string; company: string },
): boolean {
  const last = lastNameOf(name);
  const shared = companyKey(company).split(" ").includes(last);
  return has(text, shared ? nameKey(name) : last);
}

export function personIsOnPage(
  page: string,
  person: { name: string; company: string; companyAliases: string[] },
): boolean {
  if (!has(page, lastNameOf(person.name))) return false;
  return has(page, nameKey(person.name)) || companyIsOnPage(page, person);
}

export function companyIsOnPage(
  page: string,
  person: { company: string; companyAliases: string[] },
): boolean {
  return [person.company, ...person.companyAliases].some((name) =>
    has(page, companyKey(name)),
  );
}
