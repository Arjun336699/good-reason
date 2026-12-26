import { addUp } from "@/process/numbers";
import type { RunStatus, RunSummary } from "@/process/types";
import { count, duration, money } from "../format";

/** What the desk adds up to, each number with the words that make it mean something. */
export function SoFar({ runs }: { runs: RunSummary[] }) {
  const { msEach, usdEach, decided, approved, asWritten } = addUp(runs);
  return (
    <section>
      <h2 className="text-title font-semibold">So far</h2>
      <div className="mt-4 space-y-6">
        {msEach !== null && usdEach !== null && (
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 md:grid-cols-3 wide:grid-cols-1">
            <Figure
              value={duration(msEach)}
              label="for each prospect. By hand it takes about 20 minutes."
            />
            <Figure value={money(usdEach)} label="for each prospect" />
            {decided > 0 && (
              <Figure
                value={`${approved} of ${decided}`}
                label={`drafts approved, ${asWritten} of them exactly as written`}
              />
            )}
          </dl>
        )}
        <WhatBecameOfThem runs={runs} />
      </div>
    </section>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse justify-end border-t border-line/40 pt-3">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-[1.75rem] leading-9 font-semibold tracking-tight">
        {value}
      </dd>
    </div>
  );
}

const PARTS: { name: string; of: RunStatus[]; colour: string }[] = [
  { name: "Approved", of: ["approved"], colour: "bg-ink" },
  {
    name: "Waiting for you",
    of: ["ready", "question", "failed"],
    colour: "bg-you",
  },
  { name: "At work", of: ["queued", "working"], colour: "bg-you/35" },
  {
    name: "Left alone, for a reason",
    of: ["no_draft", "stopped"],
    colour: "bg-ink-3",
  },
  { name: "Skipped by you", of: ["skipped"], colour: "bg-line/50" },
];

/** One whole, split into parts. The list under the bar carries the names and numbers. */
function WhatBecameOfThem({ runs }: { runs: RunSummary[] }) {
  const parts = PARTS.map((part) => ({
    ...part,
    n: runs.filter((run) => part.of.includes(run.status)).length,
  })).filter((part) => part.n > 0);
  return (
    <div className="border-t border-line/40 pt-3">
      <p className="font-medium">{count(runs.length, "prospect")}</p>
      <div aria-hidden className="mt-2.5 flex h-2 gap-0.5">
        {parts.map((part) => (
          <span
            key={part.name}
            style={{ flexGrow: part.n }}
            className={`first:rounded-l-full last:rounded-r-full ${part.colour}`}
          />
        ))}
      </div>
      <ul className="mt-3 space-y-1">
        {parts.map((part) => (
          <li key={part.name} className="flex items-center gap-2 text-ink-2">
            <span
              aria-hidden
              className={`size-2.5 rounded-[3px] ${part.colour}`}
            />
            {part.name}
            <span className="ml-auto text-ink tabular-nums">{part.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
