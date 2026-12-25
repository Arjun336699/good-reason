import { describe, expect, it } from "vitest";
import { bodyOf, breakIntoParagraphs, readBody } from "@/process/letter";

const drafted = breakIntoParagraphs([
  { text: "You run four finance systems.", source: "F1" },
  { text: "Someone types each invoice twice.", source: "F1" },
  { text: "Zamp cut that to a day.", source: "P1" },
  { text: "Which one hurts most?", source: null },
]);

describe("the email as its reader gets it", () => {
  it("puts what we say about ourselves in a new paragraph", () => {
    expect(bodyOf(drafted)).toBe(
      "You run four finance systems. Someone types each invoice twice.\n\nZamp cut that to a day. Which one hurts most?",
    );
  });

  it("reads back an unchanged body without losing anything", () => {
    expect(readBody(bodyOf(drafted), drafted)).toEqual(drafted);
  });

  it("keeps the paragraphs and sources when the rep edits one sentence", () => {
    const body =
      "You run four finance systems. My own words here.\n\nWhich one hurts most?";
    expect(readBody(body, drafted)).toEqual([
      { text: "You run four finance systems.", source: "F1" },
      { text: "My own words here.", source: "rep" },
      { text: "Which one hurts most?", source: null, newParagraph: true },
    ]);
  });
});
