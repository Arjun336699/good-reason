import type { Problem } from "@/playbook/types";

/**
 * Does a text really talk about a problem we solve? A small model likes to say that it does.
 * So the text also has to share a word with what the playbook says about that problem.
 */

/** Words that turn up in any text about a company, so they don't show what it is about. */
const ANYWHERE =
  "about after also back bank business change company customer finance grow growth have hire into just know land late legal market money month more need open operations office often over people process report same several services shared speed start talk team than that them they this want will with work year your";

/** "Reconciling" and "reconciliations" become the same. It is rough, and that will do. */
const stem = (word: string) =>
  word.length > 4
    ? word.replace(
        /(?:iations?|ations?|ments?|ings?|als?|ies|es|ed|ly|e|(?<!s)s|y)$/,
        "",
      )
    : word;

/** Words of at least four letters, and short names in capitals such as ERP. */
const stemsIn = (text: string) =>
  new Set(
    [...text.matchAll(/\p{Lu}{2,}|\p{L}{4,}/gu)].map(([word]) =>
      stem(word.toLowerCase()),
    ),
  );

const anywhere = stemsIn(ANYWHERE);

export function talksAbout(text: string, { name, signs }: Problem): boolean {
  const telling = stemsIn(`${name} ${signs}`).difference(anywhere);
  return !stemsIn(text).isDisjointFrom(telling);
}
