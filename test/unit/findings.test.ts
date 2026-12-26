import { expect, it } from "vitest";
import { siteOf } from "@/process/rules/text";
import { toFinding } from "@/process/steps/news";

const answer = {
  url: "https://news.example/2026/close",
  publisher: "Finance Weekly",
  date: "2026-12-10",
  quote: "Corvane Foods closes its books in eleven days",
  title: "Its close takes eleven days",
  summary: "Corvane needs eleven days for its close.",
  about: "their_company",
};

it("links to a search when Gemini only has a picture from the page", () => {
  const picture = "https://news.example/files/close.jpg?width=1080";
  const { url = "" } = toFinding({ ...answer, url: picture }, "F1") ?? {};
  expect(url).toBe(
    "https://www.google.com/search?q=Finance%20Weekly%20Its%20close%20takes%20eleven%20days",
  );
  expect(siteOf(String(url), answer.publisher)).toBe("Finance Weekly");
  expect(toFinding(answer, "F1")?.url).toBe(answer.url);
});

it("leaves out papers that somebody uploaded", () => {
  expect(toFinding({ ...answer, publisher: "Scribd" }, "F1")).toBeNull();
});
