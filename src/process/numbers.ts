import { isGoing, type RunSummary } from "./types";

/** What the desk adds up to. Every number comes from the runs themselves. */
export type Numbers = {
  /** Averages over prospects that were looked into. Null while there are none. */
  msEach: number | null;
  usdEach: number | null;
  /** Drafts the rep has decided about. */
  decided: number;
  approved: number;
  asWritten: number;
};

export function addUp(runs: RunSummary[]): Numbers {
  const count = (test: (run: RunSummary) => boolean) =>
    runs.filter(test).length;
  // A run that our own records stopped cost nothing, and would make the average look good.
  const lookedInto = runs.filter((r) => !isGoing(r.status) && r.costUsd > 0);
  const average = (value: (run: RunSummary) => number) =>
    lookedInto.length === 0
      ? null
      : lookedInto.reduce((sum, run) => sum + value(run), 0) /
        lookedInto.length;
  return {
    msEach: average((run) => run.workedMs),
    usdEach: average((run) => run.costUsd),
    decided: count((r) => r.status === "approved" || r.status === "skipped"),
    approved: count((r) => r.status === "approved"),
    asWritten: count(
      (r) => r.status === "approved" && r.approvedAsWritten === true,
    ),
  };
}
