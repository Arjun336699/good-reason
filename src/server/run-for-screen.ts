import "server-only";
import type { RunEvent, RunSummary } from "@/process/types";
import { eventsAfter, loadRun, type Run, toSummary } from "@/store/runs";
import { deskId } from "./desk";

/** What the run page needs: where the run stands, and what happened since the last look. */
export type RunForScreen = {
  summary: RunSummary;
  events: RunEvent[];
  /** Known from our records, or null. */
  email: string | null;
  /** Anyone with the link may look. Only the desk it belongs to may decide. */
  mine: boolean;
};

export async function loadRunForScreen(
  id: string,
  after: number,
): Promise<{ run: Run; screen: RunForScreen } | null> {
  const [desk, run] = await Promise.all([deskId(), loadRun(id)]);
  if (!run) return null;
  return {
    run,
    screen: {
      summary: toSummary(run),
      events: await eventsAfter(id, after),
      email: run.state.email,
      mine: run.workspaceId === desk,
    },
  };
}
