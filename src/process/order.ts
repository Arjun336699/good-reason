import type { RunStatus, RunSummary } from "./types";

const TURN: RunStatus[] = ["ready", "question", "no_draft", "failed"];

/** What a rep should look at first: drafts before questions, and the strongest reason on top. */
export function byImportance(a: RunSummary, b: RunSummary): number {
  return (
    TURN.indexOf(a.status) - TURN.indexOf(b.status) ||
    (b.points ?? 0) - (a.points ?? 0)
  );
}
