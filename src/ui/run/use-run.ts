"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Action } from "@/process/actions";
import { isGoing, type RunEvent } from "@/process/types";
import { buildView } from "@/process/view";
import type { RunForScreen } from "@/server/run-for-screen";

const POLL_MS = 800;
/** Things often happen all at once. Shown this far apart, a burst reads as a sequence. */
const APART_MS = 130;
const NEVER_BEHIND_MS = 2000;
const REPLAY_SPEED = 6;
const REPLAY_GAP_MS = { least: 110, most: 1300 };

/**
 * Follows one run: asks for news while it is going, shows what happened one event at a
 * time, and can play a finished run again from the start.
 */
export function useRun(id: string, initial: RunForScreen) {
  const [run, setRun] = useState(initial);
  const [shown, setShown] = useState(initial.events.length);
  const [replaying, setReplaying] = useState(false);
  const [busy, setBusy] = useState<Action["do"] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [failedPolls, setFailedPolls] = useState(0);
  const { events, summary } = run;

  const lastSeq = useRef(initial.events.at(-1)?.seq ?? 0);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/runs/${id}?after=${lastSeq.current}`);
    if (!response.ok) throw new Error(`Status ${response.status}`);
    const next: RunForScreen = await response.json();
    lastSeq.current = Math.max(lastSeq.current, next.events.at(-1)?.seq ?? 0);
    setRun((now) => {
      const last = now.events.at(-1)?.seq ?? 0;
      const fresh = next.events.filter((event) => event.seq > last);
      return { ...next, events: [...now.events, ...fresh] };
    });
  }, [id]);

  const going = isGoing(summary.status);
  useEffect(() => {
    if (!going) return;
    let over = false;
    let timer = setTimeout(poll, POLL_MS);
    async function poll() {
      await refresh().then(
        () => setFailedPolls(0),
        () => setFailedPolls((n) => n + 1),
      );
      if (!over) timer = setTimeout(poll, POLL_MS);
    }
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [going, refresh]);

  useEffect(() => {
    const behind = events.length - shown;
    if (behind <= 0) return;
    const wait = replaying
      ? replayGap(events[shown - 1], events[shown])
      : Math.min(APART_MS, NEVER_BEHIND_MS / behind);
    const timer = setTimeout(() => {
      setShown(shown + 1);
      if (behind === 1) setReplaying(false);
    }, wait);
    return () => clearTimeout(timer);
  }, [events, shown, replaying]);

  const act = async (action: Action): Promise<boolean> => {
    setBusy(action.do);
    setProblem(null);
    try {
      const response = await fetch(`/api/runs/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action),
      });
      if (!response.ok) {
        const answer = await response.json().catch(() => null);
        setProblem(answer?.problem ?? "That didn't work. Try again.");
      }
      await refresh();
      return response.ok;
    } catch {
      setProblem("There is no connection right now. Try again.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  return {
    ...run,
    view: useMemo(() => buildView(events.slice(0, shown)), [events, shown]),
    /** False while the screen is still showing what happened a moment ago. */
    caughtUp: shown >= events.length && !replaying,
    offline: failedPolls >= 3,
    busy,
    problem,
    act,
    replaying,
    replay: () => {
      setShown(0);
      setReplaying(true);
    },
    endReplay: () => {
      setShown(events.length);
      setReplaying(false);
    },
  };
}

export type FollowedRun = ReturnType<typeof useRun>;

function replayGap(before: RunEvent | undefined, next: RunEvent): number {
  if (!before) return REPLAY_GAP_MS.most / 2;
  const real = Date.parse(next.at) - Date.parse(before.at);
  return Math.min(
    REPLAY_GAP_MS.most,
    Math.max(REPLAY_GAP_MS.least, real / REPLAY_SPEED),
  );
}
