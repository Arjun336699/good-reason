import { describe, expect, it } from "vitest";
import { nameKey, personIsOnPage } from "@/process/rules/names";
import {
  markSkipped,
  openingOf,
  pageKey,
  quoteIsOnPage,
  siteOf,
} from "@/process/rules/text";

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

describe("an editor's note in brackets", () => {
  const page =
    "We use AI for our NRV [Net Realizable Value reports for our inventory] calculation.";

  it.each([
    ["may be left out", "We use AI for our NRV calculation"],
    [
      "may be copied too",
      "We use AI for our NRV [Net Realizable Value reports for our inventory] calculation",
    ],
  ])("%s", (_, quote) => {
    expect(quoteIsOnPage(quote, page)).toBe(true);
  });

  it("is the only thing that may be left out", () => {
    expect(quoteIsOnPage("We use AI for our calculation", page)).toBe(false);
    const link = "We use AI for [our NRV](https://a.example/x) calculation.";
    expect(quoteIsOnPage("We use AI for calculation", link)).toBe(false);
  });
});

describe("a quote with a break in it", () => {
  const quote =
    "“We built it ourselves.” “It closes the books in two days,” she said";

  it("counts when the page puts the speaker between its sentences", () => {
    const page =
      "“We built it ourselves,” Haase told Fortune. “It closes the books in two days,” she said.";
    expect(quoteIsOnPage(quote, page)).toBe(true);
  });

  it("doesn't count when the page puts a whole thought there", () => {
    const page =
      "“We built it ourselves.” That took three years, two consultants and a lot of patience from everyone involved. “It closes the books in two days,” she said.";
    expect(quoteIsOnPage(quote, page)).toBe(false);
  });
});

describe("a quote that skips a sentence and doesn't say so", () => {
  const page =
    "We use AI for our stock. They used to start on it at the end of day one, and it would be a very late night for them. Now we get it done within an hour. We still take two days.";

  it("gets a mark in that place, and nowhere else", () => {
    const quote =
      "We use AI for our stock. Now we get it done within an hour. We still take two days.";
    const marked = markSkipped(quote, page);
    expect(marked).toBe(
      "We use AI for our stock. … Now we get it done within an hour. We still take two days.",
    );
    expect(quoteIsOnPage(quote, page)).toBe(false);
    expect(quoteIsOnPage(marked, page)).toBe(true);
  });

  it.each([
    [
      "when it skips nothing",
      "Now we get it done within an hour. We still take two days",
    ],
    [
      "when it has a mark already",
      "We use AI for our stock … Now we get it done within an hour",
    ],
    [
      "when other words are wrong too",
      "We use AI for our stock. Now we get it done within a minute",
    ],
    [
      "when the order is wrong",
      "We still take two days. We use AI for our stock",
    ],
  ])("stays as it is %s", (_, quote) => {
    expect(markSkipped(quote, page)).toBe(quote);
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

it.each([
  ["We still key in about nine thousand invoices a month", "We still key in"],
  ["“Every plant pays differently,” she said", "Every plant pays"],
  ["Sales rose … by 14% in the third quarter", "Sales rose"],
  ["… by the end of the year", "by the end"],
])("a second reading gets only the first words of %s", (quote, opening) => {
  expect(openingOf(quote)).toBe(opening);
});

it.each([
  [
    "however it is written",
    "http://www.paper.example/2026/close/?utm_source=x",
  ],
  ["whatever comes after the #", "https://paper.example/2026/close#comments"],
])("knows the same page %s", (_, url) => {
  expect(pageKey(url)).toBe(pageKey("https://paper.example/2026/close"));
  expect(pageKey(url)).not.toBe(
    pageKey("https://paper.example/2026/close?p=2"),
  );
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

it("never shows one of Google's own links as if it were the site", () => {
  const google =
    "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQ";
  expect(siteOf(google, "Fortune")).toBe("Fortune");
  expect(siteOf(google)).toBe("the page");
  expect(siteOf("https://www.fortune.com/2026/12/08/close", "Fortune")).toBe(
    "fortune.com",
  );
});
