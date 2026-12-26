import { describe, expect, it } from "vitest";
import { nameKey, personIsOnPage } from "@/process/rules/names";
import { findPage, quoteIsOnPage } from "@/process/rules/text";

const QUOTE =
  "We still key in about nine thousand invoices a month, and that's by hand";

describe("a quote counts as proven", () => {
  it.each([
    [
      "with curly quotes and a line break",
      "“We still key in about nine\nthousand invoices a month, and that’s by hand,” she said.",
    ],
    [
      "with links and bold words",
      "**We still key in** about [nine thousand invoices](https://a.example/x?y=1) a month, and that's _by hand_.",
    ],
    [
      "with codes in place of characters",
      "We still key in about&nbsp;nine thousand invoices a month, and that&#8217;s by hand.",
    ],
    [
      "with characters nobody sees",
      "We still key in about nine thou\u00ADsand invoices a month,\u200B and that's by hand.",
    ],
    [
      "with a big first letter and escaped signs",
      "**W**e still key in about nine thousand invoices a month, and that\\'s by hand.",
    ],
  ])("%s", (_, page) => {
    expect(quoteIsOnPage(QUOTE, `Before. ${page} After.`)).toBe(true);
  });

  it("when it skips a few words", () => {
    const page =
      "We still key in, and I hate to say it, about nine thousand invoices a month.";
    expect(
      quoteIsOnPage("We still key in … nine thousand invoices", page),
    ).toBe(true);
  });
});

describe("a quote doesn't count", () => {
  it.each([
    ["when one word differs", "We still key in about ten thousand invoices"],
    ["when the order differs", "nine thousand invoices we still key in"],
    ["when it is too short to mean anything", "key in invoices"],
  ])("%s", (_, quote) => {
    expect(quoteIsOnPage(quote, QUOTE)).toBe(false);
  });

  it("when it ties together two ends of a page", () => {
    const page = `Our invoices are fine. ${"Something else entirely. ".repeat(40)} We are cutting jobs.`;
    expect(quoteIsOnPage("Our invoices … are cutting jobs", page)).toBe(false);
  });
});

describe("the page behind an address", () => {
  const page = (url: string, askedFor = url) => ({ url, askedFor });
  const pages = [
    page("https://www.paper.example/2026/close/?utm_source=x"),
    page("https://paper.example/item?id=5"),
    page("https://paper.example/item?id=6"),
    page("https://news.example/new", "https://news.example/old"),
  ];

  it.each([
    ["however it is written", "http://paper.example/2026/close", 0],
    ["with its own number", "https://paper.example/item?id=6", 2],
    ["when the end was left out", "https://paper.example/item", 1],
    ["when it has moved", "https://news.example/old", 3],
    [
      "not when the number is another one",
      "https://paper.example/item?id=7",
      -1,
    ],
    ["not when it wasn't opened", "https://paper.example/2026", -1],
  ])("is found %s", (_, url, index) => {
    expect(findPage(pages, url)).toBe(pages[index]);
  });
});

it("knows a person by any of the names on the page", () => {
  const person = {
    name: "David V. Elkins Jr.",
    company: "Bristol-Myers Squibb Company",
    companyAliases: ["BMS"],
  };
  expect(nameKey(person.name)).toBe("david v elkins");
  expect(personIsOnPage("BMS finance chief David Elkins said", person)).toBe(
    true,
  );
  expect(personIsOnPage("David Elkins, a dentist in Ohio", person)).toBe(false);
});
