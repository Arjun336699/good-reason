import "server-only";
import { byImportance } from "@/process/order";
import type { RunEvent, RunStatus, RunSummary } from "@/process/types";
import {
  eventsAfter,
  listRuns,
  loadRun,
  type Run,
  toSummary,
} from "@/store/runs";
import { deskId } from "./desk";

/** What the run page needs: where the run stands, and what happened since the last look. */
export type RunForScreen = {
  summary: RunSummary;
  events: RunEvent[];
  /** From our own records. */
  email: string | null;
  /** Once this run needs nothing more: the next draft to review, strongest reason first. */
  next: RunSummary | null;
};

const DONE: RunStatus[] = ["approved", "skipped", "stopped", "no_draft"];

async function nextDraft(run: Run): Promise<RunSummary | null> {
  const drafts = (await listRuns(run.workspaceId)).filter(
    ({ id, status }) => status === "ready" && id !== run.id,
  );
  return drafts.sort(byImportance)[0] ?? null;
}

/**
 * A run opens only on the desk that started it. Google's terms say that whoever asked may
 * see what its search found, and nobody else.
 */
export async function loadOwnRun(id: string): Promise<Run | null> {
  const [desk, run] = await Promise.all([deskId(), loadRun(id)]);
  return run?.workspaceId === desk ? run : null;
}

export async function loadRunForScreen(
  id: string,
  after: number,
): Promise<{ run: Run; screen: RunForScreen } | null> {
  const run = await loadOwnRun(id);
  if (!run) return null;
  return {
    run,
    screen: {
      summary: toSummary(run),
      events: await eventsAfter(id, after),
      email: run.state.email,
      next: DONE.includes(run.status) ? await nextDraft(run) : null,
    },
  };
}
