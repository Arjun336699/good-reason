"use client";

import { Check, Download, Minus, SkipForward } from "lucide-react";
import { useState } from "react";
import type { RunStatus, RunSummary } from "@/process/types";
import { duration, money } from "../format";
import { buttonClass, inputClass } from "../kit";
import { STATUS_WORDS } from "../words";
import { Ago, Who } from "./who";

const KINDS: RunStatus[] = ["approved", "no_draft", "stopped", "skipped"];
/** Below this, a search field is more work than reading the list. */
const SEARCH_FROM = 10;

/** The history: who got a draft, who didn't, and why. */
export function Finished({ runs }: { runs: RunSummary[] }) {
  const [kind, setKind] = useState<RunStatus | null>(null);
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = runs.filter((run) => {
    const { name, company, role } = run.prospect;
    const text = `${name} ${company} ${role} ${run.headline}`.toLowerCase();
    return (
      (kind === null || run.status === kind) &&
      words.every((word) => text.includes(word))
    );
  });

  return (
    <section>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="text-title font-semibold">Finished</h2>
        <fieldset className="flex flex-wrap gap-1">
          <legend className="sr-only">Show</legend>
          {[null, ...KINDS].map((k) => {
            const n = k
              ? runs.filter((r) => r.status === k).length
              : runs.length;
            if (n === 0) return null;
            return (
              <button
                key={k ?? "all"}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className="rounded-full px-3 py-1 text-small text-ink-2 hover:bg-rule/60 aria-pressed:bg-ink aria-pressed:text-sheet"
              >
                {k ? STATUS_WORDS[k] : "All"}{" "}
                <span className="opacity-70">{n}</span>
              </button>
            );
          })}
        </fieldset>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {runs.some((run) => run.status === "approved") && (
            <a
              href="/api/desk/approved"
              download
              className={buttonClass({ look: "quiet", size: "small" })}
            >
              <Download aria-hidden className="size-4" />
              Approved drafts as a CSV file
            </a>
          )}
          {runs.length >= SEARCH_FROM && (
            <input
              type="search"
              aria-label="Search finished prospects"
              placeholder="Search"
              className={`${inputClass} max-w-60`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </div>
      </div>
      <ul className="mt-4 divide-y divide-rule overflow-hidden rounded-sheet bg-sheet shadow-sheet">
        {shown.map((run) => (
          <li
            key={run.id}
            className="relative grid grid-cols-1 gap-x-6 gap-y-1 px-5 py-4 hover:bg-you-soft/40 md:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_9.5rem_auto]"
          >
            <Who run={run} />
            <div className="min-w-0">
              <p>{run.headline}</p>
              {run.opening && run.status !== "stopped" && (
                <p className="line-clamp-1 text-ink-2">{run.opening}</p>
              )}
            </div>
            <Outcome run={run} />
            <p className="flex gap-3 text-small text-ink-3 md:block md:w-28 md:text-right">
              <Ago iso={run.finishedAt ?? run.createdAt} />
              <span className="md:block">
                {duration(run.workedMs)}, {money(run.costUsd)}
              </span>
            </p>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-5 py-4 text-ink-2">Nobody here fits that.</li>
        )}
      </ul>
    </section>
  );
}

function Outcome({ run }: { run: RunSummary }) {
  const Mark =
    { approved: Check, skipped: SkipForward }[run.status as "approved"] ??
    Minus;
  return (
    <p className="flex items-start gap-2 text-small">
      <span
        aria-hidden
        className={`mt-px grid size-4 shrink-0 place-items-center rounded-full text-sheet ${run.status === "approved" ? "bg-ink" : run.status === "stopped" ? "bg-stop" : "bg-ink-3"}`}
      >
        <Mark className="size-2.5" strokeWidth={3.5} />
      </span>
      <span>
        {STATUS_WORDS[run.status]}
        {run.status === "approved" && run.approvedAsWritten && (
          <span className="block text-ink-3">as written</span>
        )}
      </span>
    </p>
  );
}
