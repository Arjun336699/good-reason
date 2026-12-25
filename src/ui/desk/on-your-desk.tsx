"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { MOST_POINTS } from "@/process/rules/score";
import {
  isGoing,
  type RunStatus,
  type RunSummary,
  STEPS,
} from "@/process/types";
import { Spinner } from "../kit";
import { STEP_AT_WORK } from "../words";
import { Ago, Who } from "./who";

const NEXT: Partial<Record<RunStatus, string>> = {
  question: "Answer",
  ready: "Review",
  failed: "Look at it",
  no_draft: "Look again",
};

const TURN: RunStatus[] = ["ready", "question", "no_draft", "failed"];

/** Drafts come first, the one with the strongest reason on top. */
function byImportance(a: RunSummary, b: RunSummary): number {
  return (
    TURN.indexOf(a.status) - TURN.indexOf(b.status) ||
    (b.points ?? 0) - (a.points ?? 0)
  );
}

/** Everything that isn't finished: what is being worked on, and what waits for the rep. */
export function OnYourDesk({ runs }: { runs: RunSummary[] }) {
  const going = runs.filter((run) => isGoing(run.status)).reverse();
  const waiting = runs.filter((run) => !isGoing(run.status)).sort(byImportance);
  const drafts = waiting.filter((run) => run.status === "ready").length;
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-title font-semibold">
          {waiting.length > 0
            ? `${waiting.length} waiting for you`
            : "Nothing is waiting for you"}
        </h2>
        {drafts > 1 && (
          <p className="text-small text-ink-2">Strongest reason first</p>
        )}
      </div>
      {runs.length > 0 && (
        <ul className="mt-4 divide-y divide-rule overflow-hidden rounded-sheet bg-sheet shadow-sheet">
          {[...going, ...waiting].map((run) => (
            <li key={run.id} className="relative hover:bg-you-soft/40">
              {isGoing(run.status) ? (
                <Going run={run} />
              ) : (
                <Waiting run={run} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Waiting({ run }: { run: RunSummary }) {
  return (
    <div className="flex gap-4 px-5 py-4">
      <span
        aria-hidden
        className={`mt-2 size-2 shrink-0 rounded-full ${run.status === "failed" ? "bg-stop" : "bg-you"}`}
      />
      <div className="min-w-0 flex-1">
        <Who run={run} />
        <p className="mt-0.5">
          {run.status === "no_draft"
            ? "There was no good reason last time. It's time for another look."
            : run.headline}
        </p>
        {run.status === "ready" && run.opening && (
          <p className="mt-0.5 line-clamp-2 text-ink-2">{run.opening}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
        {run.status === "ready" && run.points !== null ? (
          <span className="text-small text-ink-2">
            {run.points} of {MOST_POINTS}
          </span>
        ) : (
          <Ago iso={run.finishedAt ?? run.createdAt} />
        )}
        <span
          aria-hidden
          className="inline-flex items-center gap-1 text-small font-semibold text-you"
        >
          {NEXT[run.status]}
          <ArrowRight className="size-3.5" />
        </span>
      </div>
    </div>
  );
}

function Going({ run }: { run: RunSummary }) {
  const at = run.step ? STEPS.indexOf(run.step) : 0;
  const inLine = run.status === "queued" && run.step === "records";
  return (
    <div className="flex gap-4 px-5 py-4">
      <span aria-hidden className="mt-1 -ml-1 text-ink-2">
        {inLine ? (
          <span className="mx-1 mt-1 block size-2 rounded-full shadow-[inset_0_0_0_1.5px_var(--color-line)]" />
        ) : (
          <Spinner />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <Who run={run} />
        <p className="mt-0.5 text-ink-2">
          {inLine || !run.step ? "In line" : STEP_AT_WORK[run.step]}
        </p>
        <Link
          href={`/runs/${run.id}`}
          tabIndex={-1}
          aria-hidden
          className="mt-3 flex max-w-60 gap-1"
        >
          {STEPS.map((step, index) => (
            <span
              key={step}
              className={`h-1 flex-1 rounded-full ${index < at ? "bg-ink" : index === at && !inLine ? "animate-pulse bg-ink/50" : "bg-rule"}`}
            />
          ))}
        </Link>
      </div>
    </div>
  );
}
