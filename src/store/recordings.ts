import "server-only";
import type { RunEvent } from "@/process/types";
import { db, toJson } from "./db";
import { newId } from "./ids";
import { eventsAfter, type Run, writeEvents } from "./runs";

/** A run that really happened, with everything it found, so that it can move to another desk. */
export type Recording = Pick<
  Run,
  | "status"
  | "prospect"
  | "state"
  | "headline"
  | "opening"
  | "approvedAsWritten"
  | "costUsd"
  | "workedMs"
> & {
  recordedOn: string; // YYYY-MM-DD
  createdAt: string;
  finishedAt: string | null;
  events: RunEvent[];
};

export async function toRecording(run: Run): Promise<Recording> {
  const createdAt = new Date(run.createdAt).toISOString();
  return {
    recordedOn: createdAt.slice(0, 10),
    status: run.status,
    prospect: run.prospect,
    state: run.state,
    headline: run.headline,
    opening: run.opening,
    approvedAsWritten: run.approvedAsWritten,
    costUsd: run.costUsd,
    workedMs: run.workedMs,
    createdAt,
    finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    events: await eventsAfter(run.id, 0),
  };
}

export async function addRecording(
  workspaceId: string,
  recording: Recording,
): Promise<string> {
  const id = newId();
  await (await db()).query(
    `insert into run (id, workspace_id, status, prospect, state, headline, opening,
                      approved_as_written, cost_usd, worked_ms, recorded_on, created_at, finished_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      id,
      workspaceId,
      recording.status,
      toJson(recording.prospect),
      toJson(recording.state),
      recording.headline,
      recording.opening,
      recording.approvedAsWritten,
      recording.costUsd,
      recording.workedMs,
      recording.recordedOn,
      recording.createdAt,
      recording.finishedAt,
    ],
  );
  await writeEvents(id, recording.events);
  return id;
}
