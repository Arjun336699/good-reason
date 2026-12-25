"use client";

import { useCallback, useEffect, useState } from "react";
import { isGoing, type RunStatus, type RunSummary } from "@/process/types";
import { Finished } from "./finished";
import { OnYourDesk } from "./on-your-desk";
import { SoFar } from "./so-far";
import { Start } from "./start";

const POLL_MS = 1500;

const FINISHED: RunStatus[] = ["approved", "skipped", "no_draft", "stopped"];

/** Where a rep starts: a new prospect, what waits for them, and what came out so far. */
export function Desk({
  initial,
  canStart,
}: {
  initial: RunSummary[];
  canStart: boolean;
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

  const finished = runs.filter((run) => FINISHED.includes(run.status));
  const open = runs.filter((run) => !FINISHED.includes(run.status));

  return (
    <div className="space-y-12 pt-4">
      <Start canStart={canStart} onStarted={refresh} />
      {runs.length > 0 && (
        <div className="grid items-start gap-x-12 gap-y-10 wide:grid-cols-[minmax(0,1fr)_19rem]">
          <OnYourDesk runs={open} />
          <SoFar runs={runs} />
        </div>
      )}
      {finished.length > 0 && <Finished runs={finished} />}
    </div>
  );
}
