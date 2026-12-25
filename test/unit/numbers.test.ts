import { expect, it } from "vitest";
import { addUp } from "@/process/numbers";
import type { RunSummary } from "@/process/types";

const run = (part: Partial<RunSummary>) =>
  ({ status: "ready", costUsd: 0.2, workedMs: 60_000, ...part }) as RunSummary;

it("averages over the prospects it really looked into", () => {
  const numbers = addUp([
    run({}),
    run({ costUsd: 0.4, workedMs: 120_000 }),
    run({ status: "stopped", costUsd: 0, workedMs: 5 }), // our records said no
    run({ status: "working", costUsd: 0.1, workedMs: 9_000 }), // not done yet
  ]);
  expect(numbers.usdEach).toBeCloseTo(0.3);
  expect(numbers.msEach).toBe(90_000);
});

it("counts what the rep decided, and has no averages for an empty desk", () => {
  const numbers = addUp([
    run({ status: "approved", approvedAsWritten: true }),
    run({ status: "approved", approvedAsWritten: false }),
    run({ status: "skipped" }),
  ]);
  expect(numbers).toMatchObject({ decided: 3, approved: 2, asWritten: 1 });
  expect(addUp([])).toMatchObject({ msEach: null, usdEach: null, decided: 0 });
});
