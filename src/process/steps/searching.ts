/** What a small model has to be told about the web, spelled out. */

export const HOW_TO_SEARCH = `- Google gives you extracts of the pages it finds. You can't open the pages, so go by the extracts.
- Copy quotes letter by letter from an extract. A program compares each one with the page, and throws it away if the words differ.
- Give each address exactly as the search gave it to you, letter by letter, also when it is a long link that starts with https://vertexaisearch.cloud.google.com. Never write an address from memory.`;

/** Without this, it opened an address from memory in a third of all cases. */
export const HOW_TO_OPEN = `Use exactly the address after "Page:", letter by letter, also when it is long. Never open one from memory.`;

/** A small model finds more with searches that are written out for it than with its own. */
export const sendThese = (searches: string[]) =>
  `Send these searches at the same time, word for word:
${searches.map((search) => `- ${search}`).join("\n")}`;

/** Search words from what is known. Some of it may be missing. */
export const query = (...words: (string | number | null)[]) =>
  words.filter(Boolean).join(" ");
