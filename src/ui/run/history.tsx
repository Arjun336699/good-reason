"use client";

import { Fragment, useState } from "react";
import { costsOf, type Entry, historyOf, searchesIn } from "@/process/history";
import type { RunEvent } from "@/process/types";
import { count, money } from "../format";
import { STEP_NAMES } from "../words";
import { PageLink } from "./evidence";
import type { FollowedRun } from "./use-run";

/** The whole run on record: every search, page, check and decision, and who made it. */
export function History({ run }: { run: FollowedRun }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="mt-10"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="w-fit font-medium text-ink-2 hover:text-ink">
        Who did what, and when
      </summary>
      {/* Only drawn when open. The times are local, and the server can't know those. */}
      {open && (
        <div className="mt-3 animate-arrive rounded-sheet bg-sheet px-4 py-3 text-small shadow-sheet sm:px-6 sm:py-4">
          <Entries entries={historyOf(run.happened)} />
          <Costs events={run.happened} />
        </div>
      )}
    </details>
  );
}

function Costs({ events }: { events: RunEvent[] }) {
  const costs = costsOf(events);
  if (costs.length === 0) return null;
  const each = costs.map(
    ([step, usd]) => `${STEP_NAMES[step].toLowerCase()} ${money(usd)}`,
  );
  const searches = searchesIn(events);
  return (
    <p className="mt-3 border-t border-rule pt-3 text-ink-2">
      The cost by step: {each.join(", ")}.
      {searches > 0 &&
        ` That is with ${count(searches, "search", "searches")} at full price. Google gives away the first 5,000 of a month.`}
    </p>
  );
}

const LOOKS: Record<Entry["who"], string> = {
  Gemini: "font-medium",
  Code: "text-ink-2",
  You: "font-medium text-you",
};

function Entries({ entries }: { entries: Entry[] }) {
  let day = "";
  return (
    <ol>
      {entries.map(({ seq, at, who, what, page }) => {
        const on = new Date(at).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        });
        const newDay = on !== day;
        day = on;
        return (
          <Fragment key={seq}>
            {newDay && (
              <li className="pt-3 pb-1 font-semibold first:pt-0">{on}</li>
            )}
            <li className="grid grid-cols-[3.5rem_3rem_minmax(0,1fr)] gap-x-2 py-1 sm:gap-x-4">
              <time dateTime={at} className="text-ink-3">
                {new Date(at).toLocaleTimeString("en-GB")}
              </time>
              <span className={LOOKS[who]}>{who}</span>
              <span className="min-w-0 break-words">
                {what}
                {page && (
                  <>
                    {" "}
                    <PageLink url={page.url}>{page.site}</PageLink>
                  </>
                )}
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
