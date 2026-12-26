import { describe, expect, it } from "vitest";
import { evidenceFrom, figuresIn, missingFrom } from "@/process/rules/facts";

const values = (text: string) => figuresIn(text).map((f) => f.value);

describe("reads every way of writing a figure", () => {
  it.each([
    ["nine thousand invoices", [9000]],
    ["9,000 invoices, or 9k", [9000, 9000]],
    ["$17.3bn", [17_300_000_000]],
    ["17.3 billion dollars", [17_300_000_000]],
    ["twenty-five plants", [25]],
    ["two hundred and fifty people", [250]],
    ["a dozen entities, two dozen banks", [12, 24]],
    ["6x faster, from 10% to 1-2 days", [6, 10, 1, 2]],
    ["in 2020 five plants", [2020, 5]],
    ["on December 8th", [8]],
    // These are not figures.
    ["Which one? Thousands of them, after Q3 at a B2B firm.", []],
  ])("%s", (text, expected) => {
    expect(values(text)).toEqual(expected);
  });
});

describe("finds what the evidence doesn't have", () => {
  const evidence = evidenceFrom([
    "We still key in about nine thousand supplier invoices a month",
    "Treasury Weekly",
    "2026-12-13",
    "Macy's",
  ]);

  it.each([
    "You told Treasury Weekly that Macy's still keys in 9,000 invoices a month.",
    "Two weeks ago, on December 13, you talked about your ERPs.",
    "How does your CFO close the books at Macy's?",
  ])("nothing in: %s", (sentence) => {
    expect(missingFrom(evidence, sentence)).toBeNull();
  });

  it.each([
    ["Your team keys in 12,000 invoices.", "12,000"],
    ["That takes twenty people.", "twenty"],
    ["Most of it goes into Oracle by hand.", "Oracle"],
    ["You told Finance Weekly about it.", "Finance Weekly"],
  ])("%s", (sentence, missing) => {
    expect(missingFrom(evidence, sentence)).toBe(missing);
  });
});
