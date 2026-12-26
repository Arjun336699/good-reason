"use client";

import { useCallback, useEffect, useState } from "react";
import {
  isGoing,
  type Prospect,
  type RunStatus,
  type RunSummary,
} from "@/process/types";
import { day, isDue } from "../format";
import { StepsTable } from "../how/steps-table";
import { Finished } from "./finished";
import { OnYourDesk } from "./on-your-desk";
import { SoFar } from "./so-far";
import { Start } from "./start";

const POLL_MS = 1500;

const FINISHED: RunStatus[] = ["approved", "skipped", "no_draft", "stopped"];

/** Over and done with, unless the day has come to look again. */
function isFinished({ status, lookAgainOn }: RunSummary): boolean {
  return (
    FINISHED.includes(status) && !(lookAgainOn !== null && isDue(lookAgainOn))
  );
}

/** Where a rep starts: a new prospect, what waits for them, and what came out so far. */
export function Desk({
  initial,
  canStart,
  asked,
}: {
  initial: RunSummary[];
  canStart: boolean;
  /** A prospect that came with the link, for example from a CRM. */
  asked: Prospect;
}) {
  const [runs, setRuns] = useState(initial);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/desk").catch(() => null);
    if (response?.ok) setRuns((await response.json()).runs);
  }, []);

  // Someone who comes back from a run, or from another tab, sees how things stand now.
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  const going = runs.some((run) => isGoing(run.status));
  useEffect(() => {
    if (!going) return;
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [going, refresh]);

  const finished = runs.filter(isFinished);
  const open = runs.filter((run) => !isFinished(run));
  // A new desk may come with recorded runs, so that there is something to look at.
  const isNew = runs.every((run) => run.recordedOn !== null);

  return (
    <div className="space-y-12 pt-4">
      <Start
        key={JSON.stringify(asked)}
        asked={asked}
        canStart={canStart}
        isNew={isNew}
        onStarted={refresh}
      />
      {runs.length === 0 && (
        <section>
          <h2 className="mb-4 text-title font-semibold">
            From a name to a draft
          </h2>
          <StepsTable />
        </section>
      )}
      {runs.length > 0 && (
        <div>
          {isNew && (
            <p className="mb-6 max-w-[44rem] text-ink-2">
              These are real runs from {day(runs[0].recordedOn)}, so that you
              can look around right away. Start your own above.
            </p>
          )}
          <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 wide:grid-cols-[minmax(0,1fr)_19rem]">
            <OnYourDesk runs={open} />
            <SoFar runs={runs} />
          </div>
        </div>
      )}
      {finished.length > 0 && <Finished runs={finished} />}
    </div>
  );
}
