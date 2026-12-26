import { splitSentences } from "./rules/text";
import type { Draft, Person, Sentence } from "./types";

/** The email as its reader gets it: on the screen, copied, or opened in a mail app. */

export function greeting(person: Person): string {
  return `Hi ${person.firstName},`;
}

/** What we say about ourselves starts a new paragraph. The rest stays together. */
export function breakIntoParagraphs(sentences: Sentence[]): Sentence[] {
  const aboutUs = sentences.findIndex((s) => s.source?.startsWith("P"));
  return sentences.map((s, index) =>
    index > 0 && index === aboutUs ? { ...s, newParagraph: true } : s,
  );
}

export function paragraphsOf(sentences: Sentence[]): Sentence[][] {
  const paragraphs: Sentence[][] = [];
  for (const sentence of sentences) {
    if (sentence.newParagraph || paragraphs.length === 0) paragraphs.push([]);
    paragraphs[paragraphs.length - 1].push(sentence);
  }
  return paragraphs;
}

/** The part between the greeting and the name, as plain text. */
export function bodyOf(sentences: Sentence[]): string {
  return paragraphsOf(sentences)
    .map((paragraph) => paragraph.map((s) => s.text).join(" "))
    .join("\n\n");
}

export function emailText(draft: Draft): string {
  return [draft.greeting, bodyOf(draft.sentences), draft.signOff].join("\n\n");
}

/**
 * Reads back what the rep typed. Sentences they left alone keep their source, and the rest
 * count as the rep's own words.
 */
export function readBody(body: string, before: Sentence[]): Sentence[] {
  return body.split(/\n\s*\n/).flatMap((paragraph, block) =>
    splitSentences(paragraph).map((text, index): Sentence => {
      const source = before.find((s) => s.text === text)?.source;
      return {
        text,
        source: source === undefined ? "rep" : source,
        ...(block > 0 && index === 0 ? { newParagraph: true } : {}),
      };
    }),
  );
}
