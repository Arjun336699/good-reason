"use client";

import { Check, Minus, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { StepState, StepView } from "@/process/view";
import { duration } from "../format";
import { STEP_AT_WORK, STEP_NAMES } from "../words";

/** The seven steps, from top to bottom, with what came out of each. */
export function Steps({ steps, live }: { steps: StepView[]; live: boolean }) {
  return (
    <div>
      <ol>
        {steps.map((step, index) => (
          <StepRow
            key={step.id}
            step={step}
            last={index === steps.length - 1}
            live={live}
          />
        ))}
      </ol>
      <p className="mt-2 max-w-[15rem] border-t border-rule pt-4 text-small text-ink-3">
        Gemini reads, labels and writes. Plain code checks the quotes, adds up
        the points and picks the reason.
      </p>
    </div>
  );
}

function StepRow({
  step,
  last,
  live,
}: {
  step: StepView;
  last: boolean;
  live: boolean;
}) {
  const { state } = step;
  const strong = state === "running" || state === "needs_you";
  return (
    <li
      className="relative flex gap-3 pb-5"
      aria-current={strong ? "step" : undefined}
    >
      {!last && (
        <span
          aria-hidden
          className={`absolute top-5 bottom-0 left-[8.5px] w-px transition-colors duration-500 ${state === "done" ? "bg-ink" : "bg-line/40"}`}
        />
      )}
      <StepMark state={state} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span
            className={`leading-5 ${strong ? "font-semibold" : state === "waiting" ? "text-ink-3" : "font-medium"}`}
          >
            {STEP_NAMES[step.id]}
          </span>
          <span className="ml-auto shrink-0 text-small text-ink-3 tabular-nums">
            {state === "running" && live && step.startedAt ? (
              <Ticker since={step.startedAt} />
            ) : (
              step.tookMs !== null &&
              step.tookMs >= 1000 &&
              duration(step.tookMs)
            )}
          </span>
        </div>
        <p
          className={`text-small ${state === "stopped" || state === "failed" ? "text-stop" : "text-ink-2"}`}
        >
          {state === "running" ? atWork(step) : step.result}
        </p>
      </div>
    </li>
  );
}

const atWork = ({ id, trouble }: StepView) =>
  trouble ? `${trouble} Asking again…` : STEP_AT_WORK[id];

export function StepMark({ state }: { state: StepState }) {
  const base =
    "relative z-10 mt-px grid size-[18px] shrink-0 place-items-center rounded-full";
  switch (state) {
    case "waiting":
      return (
        <span
          aria-hidden
          className={`${base} bg-desk shadow-[inset_0_0_0_1.5px_var(--color-line)]`}
        />
      );
    case "running":
      return (
        <span aria-hidden className={`${base} bg-desk`}>
          <span className="size-full animate-turn rounded-full border-2 border-ink/20 border-t-ink" />
        </span>
      );
    case "done":
      return (
        <span aria-hidden className={`${base} bg-ink text-sheet`}>
          <Check className="size-3" strokeWidth={3} />
        </span>
      );
    case "needs_you":
      return (
        <span
          aria-hidden
          className={`${base} bg-you shadow-[0_0_0_4px_var(--color-you-soft)]`}
        >
          <span className="size-1.5 rounded-full bg-sheet" />
        </span>
      );
    case "stopped":
    case "failed":
      return (
        <span aria-hidden className={`${base} bg-stop text-sheet`}>
          {state === "stopped" ? (
            <Minus className="size-3" strokeWidth={3} />
          ) : (
            <X className="size-3" strokeWidth={3} />
          )}
        </span>
      );
  }
}

/** Counts up while a step is at work. */
function Ticker({ since }: { since: string }) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const read = () => setMs(Math.max(0, Date.now() - Date.parse(since)));
    read();
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  }, [since]);
  return ms >= 1000 ? duration(ms) : null;
}

/** The same steps on a narrow screen: a line of seven marks, and the details on demand. */
export function StepsInShort({
  steps,
  live,
}: {
  steps: StepView[];
  live: boolean;
}) {
  const reached = steps.findLast((s) => s.state !== "waiting") ?? steps[0];
  const number = steps.indexOf(reached) + 1;
  return (
    <details className="group">
      <summary className="list-none rounded-sheet bg-sheet p-4 shadow-sheet [&::-webkit-details-marker]:hidden">
        <span className="flex gap-1" aria-hidden>
          {steps.map((s) => (
            <span
              key={s.id}
              className={`h-1.5 flex-1 rounded-full ${BAR[s.state]}`}
            />
          ))}
        </span>
        <span className="mt-3 flex items-baseline justify-between gap-2">
          <span className="font-semibold">{STEP_NAMES[reached.id]}</span>
          <span className="shrink-0 text-small text-you group-open:hidden">
            Step {number} of {steps.length}
          </span>
          <span className="hidden shrink-0 text-small text-you group-open:inline">
            Close
          </span>
        </span>
        <span className="block text-ink-2">
          {reached.state === "running" ? atWork(reached) : reached.result}
        </span>
      </summary>
      <div className="px-4 pt-5">
        <Steps steps={steps} live={live} />
      </div>
    </details>
  );
}

const BAR: Record<StepState, string> = {
  waiting: "bg-rule",
  running: "bg-ink/40 animate-pulse",
  done: "bg-ink",
  needs_you: "bg-you",
  stopped: "bg-stop",
  failed: "bg-stop",
};
