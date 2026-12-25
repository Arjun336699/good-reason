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
  /** From the records of this desk, so nobody else gets to see it. */
  email: string | null;
  /** Anyone with the link may look. Only the desk it belongs to may decide. */
  mine: boolean;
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

export async function loadRunForScreen(
  id: string,
  after: number,
): Promise<{ run: Run; screen: RunForScreen } | null> {
  const [desk, run] = await Promise.all([deskId(), loadRun(id)]);
  if (!run) return null;
  const mine = run.workspaceId === desk;
  return {
    run,
    screen: {
      summary: toSummary(run),
      events: await eventsAfter(id, after),
      email: mine ? run.state.email : null,
      mine,
      next: mine && DONE.includes(run.status) ? await nextDraft(run) : null,
    },
  };
}
