"use client";

import {
  ArrowLeft,
  ArrowRight,
  Play,
  SkipForward,
  Square,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { hostOf, linkToQuote } from "@/process/rules/text";
import { isGoing, type Person, type RunSummary } from "@/process/types";
import type { RunForScreen } from "@/server/run-for-screen";
import { day, duration, isDue, money } from "../format";
import { Button } from "../kit";
import { Evidence, hasEvidence, PageLink } from "./evidence";
import { History } from "./history";
import { EmptySheet, footnotes, Letter } from "./letter";
import {
  canAct,
  FailureCard,
  NoDraftCard,
  QuestionCard,
  StopCard,
} from "./outcome";
import { Steps, StepsInShort } from "./steps";
import { type FollowedRun, useRun } from "./use-run";

/** One prospect: how it went on the left, what was found in the middle, the draft on the right. */
export function RunScreen({
  id,
  initial,
}: {
  id: string;
  initial: RunForScreen;
}) {
  const run = useRun(id, initial);
  const { view } = run;
  const [version, setVersion] = useState<number | null>(null);
  const [litId, setLitId] = useState<string | null>(null);
  const lit = { id: litId, set: setLitId };

  // A new version always comes to the front.
  const [seen, setSeen] = useState(view.drafts.length);
  if (seen !== view.drafts.length) {
    setSeen(view.drafts.length);
    setVersion(null);
  }
  const draft = view.drafts.at(version === null ? -1 : version - 1);
  const notes = footnotes(draft);

  // On a phone, the draft and whatever waits for an answer come before the evidence.
  const outcomeFirst = Boolean(
    draft ||
      view.writing ||
      view.question ||
      view.stop ||
      view.noDraft ||
      view.failure,
  );
  const mayChoose =
    canAct(run) &&
    run.busy === null &&
    ["ready", "no_draft", "skipped"].includes(run.summary.status);

  return (
    <>
      <Head id={id} run={run} />
      <div className="mt-6 grid grid-cols-1 items-start gap-x-10 gap-y-6 md:grid-cols-2 wide:grid-cols-[15rem_minmax(0,1fr)_minmax(0,1.08fr)]">
        <section
          aria-label="Steps"
          className="md:col-span-2 wide:sticky wide:top-6 wide:col-span-1"
        >
          <div className="hidden wide:block">
            <Steps steps={view.steps} live={!run.replaying} />
          </div>
          <div className="wide:hidden">
            <StepsInShort steps={view.steps} live={!run.replaying} />
          </div>
        </section>
        {(hasEvidence(view) || !outcomeFirst) && (
          <section
            aria-label="What it found"
            className={outcomeFirst ? "max-md:order-2" : ""}
          >
            <Evidence
              view={view}
              notes={notes}
              lit={lit}
              onUse={
                mayChoose
                  ? (findingId) => run.act({ do: "use_reason", findingId })
                  : null
              }
            />
          </section>
        )}
        <section
          aria-label="What comes out"
          aria-live="polite"
          // Read out the finished draft, not every sentence on the way there.
          aria-busy={view.writing !== null}
        >
          {view.failure ? (
            <FailureCard run={run} message={view.failure} />
          ) : view.question ? (
            <QuestionCard run={run} question={view.question} />
          ) : view.stop ? (
            <StopCard run={run} stop={view.stop} />
          ) : view.noDraft ? (
            <NoDraftCard run={run} noDraft={view.noDraft} />
          ) : draft && !view.writing ? (
            <Letter
              run={run}
              draft={draft}
              onVersion={setVersion}
              notes={notes}
              lit={lit}
            />
          ) : (
            <EmptySheet run={run} />
          )}
          {run.next && run.caughtUp && <UpNext next={run.next} />}
        </section>
      </div>
      <History run={run} />
    </>
  );
}

/** From one decision straight to the next, without a detour over the desk. */
function UpNext({ next }: { next: RunSummary }) {
  const { name, company } = next.prospect;
  return (
    <Link
      href={`/runs/${next.id}`}
      className="group mt-4 flex animate-arrive items-center gap-4 rounded-sheet bg-sheet px-6 py-4 shadow-sheet hover:bg-you-soft/40"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-small text-ink-2">Up next</span>
        <span className="block">
          <span className="font-semibold">{name}</span>, {company}
        </span>
        <span className="block truncate text-ink-2">{next.headline}</span>
      </span>
      <ArrowRight aria-hidden className="size-4 shrink-0 text-you" />
    </Link>
  );
}

/** Who it is, and the page that says so. */
function Confirmed({ person }: { person: Person }) {
  const { role, company, since, source } = person;
  return (
    <>
      <span>
        {[role, company].filter(Boolean).join(", ")}
        {since && ` ${isDue(since) ? "since" : "from"} ${day(since)}`}
      </span>
      {source && (
        <span className="flex items-baseline gap-1 text-small text-ink-3">
          {source.checked ? "Confirmed on" : "According to"}
          <PageLink
            url={linkToQuote(source.url, source.checked ? source.quote : null)}
          >
            {hostOf(source.url)}
          </PageLink>
        </span>
      )}
    </>
  );
}

function Head({ id, run }: { id: string; run: FollowedRun }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const { summary, mine, replaying, view } = run;
  const prospect = view.prospect ?? summary.prospect;
  const going = isGoing(summary.status);

  const remove = async () => {
    await fetch(`/api/runs/${id}`, { method: "DELETE" });
    router.push("/");
  };

  return (
    <header className="pt-2">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-small text-ink-2 hover:text-ink"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        Desk
      </Link>
      <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-display font-bold">{prospect.name}</h1>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-lead text-ink-2">
            {view.person ? (
              <Confirmed person={view.person} />
            ) : (
              [prospect.role, prospect.company].filter(Boolean).join(", ")
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {!going && run.caughtUp && (
            <p className="mr-2 text-small text-ink-3">
              {summary.recordedOn && `Recorded on ${day(summary.recordedOn)}. `}
              Took {duration(summary.workedMs)} and cost{" "}
              {money(summary.costUsd)}
            </p>
          )}
          {run.offline && (
            <output className="text-small text-stop">
              No connection. Trying again…
            </output>
          )}
          {replaying ? (
            <Button size="small" onClick={run.endReplay}>
              <SkipForward aria-hidden className="size-3.5" />
              Skip to the end
            </Button>
          ) : going ? (
            mine && (
              <Button
                size="small"
                busy={run.busy === "stop"}
                onClick={() => run.act({ do: "stop" })}
              >
                <Square aria-hidden className="size-3" fill="currentColor" />
                Stop
              </Button>
            )
          ) : (
            <Button size="small" onClick={run.replay}>
              <Play aria-hidden className="size-3" fill="currentColor" />
              Replay
            </Button>
          )}
          {mine && !going && !replaying && (
            <Button
              size="small"
              look={sure ? "gone" : "faint"}
              onClick={sure ? remove : () => setSure(true)}
              onBlur={() => setSure(false)}
              aria-label={sure ? undefined : "Delete this run"}
              title={sure ? undefined : "Delete this run"}
            >
              {sure ? (
                "Delete for good"
              ) : (
                <Trash2 aria-hidden className="size-4" />
              )}
            </Button>
          )}
        </div>
      </div>
      {replaying && (
        <output className="mt-3 block text-small text-ink-2">
          This is a replay of a finished run, about six times as fast.
        </output>
      )}
    </header>
  );
}
