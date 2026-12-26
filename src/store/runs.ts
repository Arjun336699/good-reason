import "server-only";
import { newState, type RunState } from "@/process/state";
import type {
  EventBody,
  Prospect,
  RunEvent,
  RunStatus,
  RunSummary,
  Step,
} from "@/process/types";
import { db, toJson } from "./db";
import { newId } from "./ids";

/** How many prospects of one desk are worked on at the same time. */
const PARALLEL = 2;
/** A worker renews its lease while it lives. When it dies, another one takes over. */
const LEASE = "40 seconds";
export const HEARTBEAT_MS = 12_000;
const MOST_ATTEMPTS = 4;

export type Run = {
  id: string;
  workspaceId: string;
  status: RunStatus;
  prospect: Prospect;
  state: RunState;
  costUsd: number;
  workedMs: number;
  attempt: number;
  leaseUntil: Date | null;
  recordedOn: string | null;
  createdAt: Date;
  finishedAt: Date | null;
  headline: string | null;
  opening: string | null;
  approvedAsWritten: boolean | null;
};

type Row = {
  id: string;
  workspace_id: string;
  status: RunStatus;
  prospect: Prospect;
  state: RunState;
  cost_usd: number;
  worked_ms: number;
  attempt: number;
  lease_until: Date | null;
  recorded_on: string | null;
  created_at: Date;
  finished_at: Date | null;
  headline: string | null;
  opening: string | null;
  approved_as_written: boolean | null;
};

const toRun = (row: Row): Run => ({ ...basics(row), state: row.state });

/** Everything about a run except what it found. */
function basics(row: Omit<Row, "state">): Omit<Run, "state"> {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    status: row.status,
    prospect: row.prospect,
    costUsd: Number(row.cost_usd),
    workedMs: row.worked_ms,
    attempt: row.attempt,
    leaseUntil: row.lease_until,
    recordedOn: row.recorded_on,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    headline: row.headline,
    opening: row.opening,
    approvedAsWritten: row.approved_as_written,
  };
}

export function toSummary(run: Run): RunSummary {
  const { next, lookAgainOn, judgements, reasonId } = run.state;
  const reason = judgements.find((j) => j.id === reasonId);
  return summarise(run, { next, lookAgainOn, points: reason?.points.total });
}

function summarise(
  run: Omit<Run, "state">,
  state: Pick<RunState, "next" | "lookAgainOn"> & { points?: number | null },
): RunSummary {
  return {
    id: run.id,
    status: run.status,
    step: state.next,
    prospect: run.prospect,
    headline: run.headline,
    opening: run.opening,
    points: state.points ?? null,
    createdAt: new Date(run.createdAt).toISOString(),
    finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    workedMs: run.workedMs,
    costUsd: run.costUsd,
    approvedAsWritten: run.approvedAsWritten,
    lookAgainOn: run.status === "no_draft" ? state.lookAgainOn : null,
    recordedOn: run.recordedOn,
  };
}

export async function createRun(
  workspaceId: string,
  prospect: Prospect,
): Promise<string> {
  const id = newId();
  await (await db()).query(
    `insert into run (id, workspace_id, status, prospect, state, created_at)
     values ($1, $2, 'queued', $3, $4, clock_timestamp())`,
    [id, workspaceId, toJson(prospect), toJson(newState())],
  );
  const at = new Date().toISOString();
  await writeEvents(id, [
    { seq: 1, at, step: "records", body: { kind: "asked", prospect } },
  ]);
  return id;
}

/** Runs this desk started in the last 24 hours. The examples it came with don't count. */
export async function runsToday(workspaceId: string): Promise<number> {
  const rows = await (await db()).query<{ n: number }>(
    `select count(*)::int as n from run
      where workspace_id = $1 and recorded_on is null
        and created_at > now() - interval '24 hours'`,
    [workspaceId],
  );
  return rows[0].n;
}

export async function loadRun(id: string): Promise<Run | null> {
  const rows = await (await db()).query<Row>(
    "select * from run where id = $1",
    [id],
  );
  return rows[0] ? toRun(rows[0]) : null;
}

/** The desk asks for this every second or two, so the pages and quotes stay behind. */
export async function listRuns(workspaceId: string): Promise<RunSummary[]> {
  const rows = await (await db()).query<
    Omit<Row, "state"> & {
      next: RunState["next"];
      look_again_on: string | null;
      points: number | null;
    }
  >(
    `select id, workspace_id, status, prospect, headline, opening, approved_as_written,
            cost_usd, worked_ms, attempt, lease_until, recorded_on, created_at, finished_at,
            state->>'next' as next,
            state->>'lookAgainOn' as look_again_on,
            (select (j->'points'->>'total')::int
               from jsonb_array_elements(state->'judgements') j
              where j->>'id' = state->>'reasonId') as points
       from run where workspace_id = $1 order by created_at desc limit 500`,
    [workspaceId],
  );
  return rows.map(({ next, look_again_on, points, ...row }) =>
    summarise(basics(row), { next, lookAgainOn: look_again_on, points }),
  );
}

/** The approved ones with everything they hold, for the file a rep takes along. */
export async function approvedRuns(workspaceId: string): Promise<Run[]> {
  const rows = await (await db()).query<Row>(
    `select * from run where workspace_id = $1 and status = 'approved'
      order by finished_at desc`,
    [workspaceId],
  );
  return rows.map(toRun);
}

export async function eventsAfter(
  id: string,
  seq: number,
): Promise<RunEvent[]> {
  const rows = await (await db()).query<{
    seq: number;
    at: Date;
    step: Step;
    body: EventBody;
  }>(
    "select seq, at, step, body from event where run_id = $1 and seq > $2 order by seq",
    [id, seq],
  );
  return rows.map((row) => ({ ...row, at: new Date(row.at).toISOString() }));
}

/** Work that nobody is doing: new runs, and runs whose worker died. */
const NEEDS_WORKER = `(status = 'queued' or (status = 'working' and (lease_until is null or lease_until < now())))`;

export async function deskNeedsWorker(workspaceId: string): Promise<boolean> {
  const rows = await (await db()).query(
    `select 1 from run where workspace_id = $1 and ${NEEDS_WORKER} limit 1`,
    [workspaceId],
  );
  return rows.length > 0;
}

/** Takes the next run in line, so that no two workers ever hold the same one. */
export async function claimNext(workspaceId: string): Promise<Run | null> {
  const rows = await (await db()).query<Row>(
    `update run
        set status = 'working',
            attempt = attempt + 1,
            lease_until = now() + interval '${LEASE}'
      where id = (
        select id from run
         where workspace_id = $1
           and ${NEEDS_WORKER}
           and (select count(*) from run
                 where workspace_id = $1 and status = 'working' and lease_until >= now()) < ${PARALLEL}
         order by created_at
         limit 1
         for update skip locked
      )
      returning *`,
    [workspaceId],
  );
  return rows[0] ? toRun(rows[0]) : null;
}

export const triedTooOften = (run: Run) => run.attempt > MOST_ATTEMPTS;

/** False when the run was stopped or deleted meanwhile, so the worker should quit. */
export async function renewLease(id: string): Promise<boolean> {
  const rows = await (await db()).query(
    `update run set lease_until = now() + interval '${LEASE}'
      where id = $1 and status = 'working' returning id`,
    [id],
  );
  return rows.length > 0;
}

export type Progress = {
  state?: RunState;
  status?: RunStatus;
  prospect?: Prospect;
  headline?: string | null;
  opening?: string | null;
  approvedAsWritten?: boolean | null;
  addCost?: number;
  addWorkedMs?: number;
  resetAttempts?: boolean;
  /** Lets go of a run that isn't finished, so that the next free worker takes it. */
  handOver?: boolean;
};

const OVER: RunStatus[] = [
  "no_draft",
  "stopped",
  "approved",
  "skipped",
  "failed",
  "ready",
];

/**
 * Saves only what is given. With `from`, it saves only if the run still has one of those
 * statuses, so a double click or a late worker can't undo a decision.
 */
export async function saveRun(
  id: string,
  progress: Progress,
  from?: RunStatus[],
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [id];
  const set = (column: string, value: unknown, cast = "") => {
    params.push(value);
    sets.push(`${column} = $${params.length}${cast}`);
  };
  if (progress.state) set("state", toJson(progress.state));
  if (progress.prospect) set("prospect", toJson(progress.prospect));
  if (progress.headline !== undefined) set("headline", progress.headline);
  if (progress.opening !== undefined) set("opening", progress.opening);
  if (progress.approvedAsWritten !== undefined) {
    set("approved_as_written", progress.approvedAsWritten);
  }
  if (progress.addCost) {
    params.push(progress.addCost);
    sets.push(`cost_usd = cost_usd + $${params.length}`);
  }
  if (progress.addWorkedMs) {
    params.push(Math.round(progress.addWorkedMs));
    sets.push(`worked_ms = worked_ms + $${params.length}`);
  }
  if (progress.resetAttempts || progress.handOver) sets.push("attempt = 0");
  if (progress.handOver) sets.push("lease_until = null");
  if (progress.status) {
    set("status", progress.status);
    if (progress.status !== "working") sets.push("lease_until = null");
    sets.push(
      OVER.includes(progress.status)
        ? "finished_at = now()"
        : "finished_at = null",
    );
  }
  if (sets.length === 0) return true;
  let guard = "";
  if (from) {
    params.push(from);
    guard = ` and status = any($${params.length})`;
  }
  const rows = await (await db()).query(
    `update run set ${sets.join(", ")} where id = $1${guard} returning id`,
    params,
  );
  return rows.length > 0;
}

export async function deleteRun(
  id: string,
  workspaceId: string,
): Promise<void> {
  await (await db()).query(
    "delete from run where id = $1 and workspace_id = $2",
    [id, workspaceId],
  );
}

/**
 * Writes events in order without making the work wait. Events that arrive while a write
 * is under way go out together in the next one.
 */
export class EventLog {
  private waiting: RunEvent[] = [];
  private writing: Promise<void> | null = null;
  private problem: unknown = null;

  private constructor(
    private readonly runId: string,
    private seq: number,
  ) {}

  /**
   * `skip` leaves a gap in the numbers. An action needs that when a worker may still be
   * writing: its last events then come before the action instead of clashing with it.
   */
  static async open(runId: string, skip = 0): Promise<EventLog> {
    const rows = await (await db()).query<{ last: number | null }>(
      "select max(seq) as last from event where run_id = $1",
      [runId],
    );
    return new EventLog(runId, (rows[0]?.last ?? 0) + skip);
  }

  add(step: Step, body: EventBody): void {
    this.seq += 1;
    this.waiting.push({
      seq: this.seq,
      at: new Date().toISOString(),
      step,
      body,
    });
    this.writing ??= this.write();
  }

  /** Waits until everything is saved, and reports a write that went wrong. */
  async flush(): Promise<void> {
    while (this.writing) await this.writing;
    if (this.problem) throw this.problem;
  }

  private async write(): Promise<void> {
    try {
      while (this.waiting.length > 0) {
        const batch = this.waiting;
        this.waiting = [];
        await writeEvents(this.runId, batch);
      }
    } catch (error) {
      this.problem = error;
    } finally {
      this.writing = null;
    }
  }
}

export async function writeEvents(
  runId: string,
  events: RunEvent[],
): Promise<void> {
  await (await db()).query(
    `insert into event (run_id, seq, at, step, body)
     select $1, e.seq, e.at, e.step, e.body
       from jsonb_to_recordset($2::jsonb) as e(seq integer, at timestamptz, step text, body jsonb)
     on conflict (run_id, seq) do nothing`,
    [runId, toJson(events)],
  );
}
