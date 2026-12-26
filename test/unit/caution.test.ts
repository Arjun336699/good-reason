import { expect, it } from "vitest";
import { findCaution } from "@/process/steps/reason";
import type { Finding, Judgement, OffLimits } from "@/process/types";

const TODAY = new Date("2026-12-26T09:00:00Z");

const finding = (id: string, title: string, date: string) =>
  ({ id, title, date }) as Finding;
const label = (id: string, offLimits: OffLimits | null) =>
  ({ id, offLimits }) as Judgement;

it("keeps the draft away from all recent bad news, not only the latest", () => {
  const caution = findCaution(
    [
      finding("F1", "Cut 400 jobs", "2026-11-11"),
      finding("F2", "A cyberattack took systems down", "2026-11-18"),
      finding("F3", "Settled a lawsuit", "2026-03-01"),
      finding("F4", "Opened an office", "2026-12-01"),
    ],
    [
      label("F1", "job_cuts"),
      label("F2", "security_breach"),
      label("F3", "legal_trouble"),
      label("F4", null),
    ],
    { findings: {}, words_to_avoid: ["claims"] },
    TODAY,
  );
  expect(caution?.news.map((n) => n.findingId)).toEqual(["F2", "F1"]);
  expect(caution?.avoid).toEqual(
    expect.arrayContaining(["headcount", "breach", "claims"]),
  );
  // The lawsuit is too long ago to hurt an email today.
  expect(caution?.avoid).not.toContain("lawsuit");
});
