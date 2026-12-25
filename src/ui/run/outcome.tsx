"use client";

import { ArrowRight, ArrowUpRight, CalendarClock } from "lucide-react";
import { type ReactNode, useState } from "react";
import { hostOf, linkToQuote } from "@/process/rules/text";
import type { NoDraft, Question, Stop } from "@/process/types";
import { day, isDue } from "../format";
import { Button, inputClass, Problem } from "../kit";
import type { FollowedRun } from "./use-run";

/** What came out, or what the process needs from the rep before it can go on. */

type Props = { run: FollowedRun };

function Card({ children }: { children: ReactNode }) {
  return (
    <section className="animate-arrive rounded-sheet bg-sheet p-6 shadow-lifted">
      {children}
    </section>
  );
}

/** Only the desk that started the run may act, and only on what is on the screen. */
export const canAct = (run: FollowedRun) => run.mine && run.caughtUp;

export function QuestionCard({
  run,
  question,
}: Props & { question: Question }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const allowed = canAct(run);
  const busy = run.busy === "answer";
  const { source } = question;

  const answer = (option: string | null) => {
    setPicked(option);
    run.act({ do: "answer", option, text });
  };

  return (
    <Card>
      <h2 className="text-title font-semibold">{question.title}</h2>
      <p className="mt-2 text-ink-2">{question.text}</p>
      {source?.quote && (
        <figure className="mt-4">
          <blockquote className="font-quote text-[1.1875rem] leading-7">
            “
            <span className={source.checked ? "marked drawn" : ""}>
              {source.quote}
            </span>
            ”
          </blockquote>
          <figcaption className="mt-1.5 text-small">
            <a
              href={linkToQuote(source.url, source.quote)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-you hover:underline"
            >
              {hostOf(source.url)}
              <ArrowUpRight aria-hidden className="size-3.5" />
            </a>
          </figcaption>
        </figure>
      )}
      <ul className="mt-5 space-y-2">
        {question.options.map((option) => (
          <li key={option.id} className="flex items-stretch gap-2">
            <button
              type="button"
              disabled={!allowed || run.busy !== null}
              onClick={() => answer(option.id)}
              className={`group flex flex-1 items-center gap-3 rounded-control px-4 py-3 text-left shadow-[inset_0_0_0_1px_var(--color-line)] transition-colors enabled:hover:bg-you-soft enabled:hover:shadow-[inset_0_0_0_1.5px_var(--color-you)] disabled:opacity-60 ${busy && picked === option.id ? "bg-you-soft" : ""}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{option.label}</span>
                {option.detail && (
                  <span className="block text-small text-ink-2">
                    {option.detail}
                  </span>
                )}
              </span>
              <ArrowRight
                aria-hidden
                className="size-4 shrink-0 text-ink-3 group-enabled:group-hover:text-you"
              />
            </button>
            {option.url && (
              <a
                href={option.url}
                target="_blank"
                rel="noreferrer"
                title={hostOf(option.url)}
                aria-label={`Look at ${hostOf(option.url)}`}
                className="grid w-11 shrink-0 place-items-center rounded-control text-you hover:bg-you-soft"
              >
                <ArrowUpRight aria-hidden className="size-4" />
              </a>
            )}
          </li>
        ))}
      </ul>
      {question.textLabel && (
        <form
          className="mt-5"
          onSubmit={(event) => {
            event.preventDefault();
            answer(null);
          }}
        >
          <label className="block text-small font-medium" htmlFor="detail">
            {question.textLabel}
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="detail"
              className={inputClass}
              value={text}
              disabled={!allowed}
              onChange={(event) => setText(event.target.value)}
            />
            <Button
              type="submit"
              disabled={!allowed || !text.trim() || run.busy !== null}
              busy={busy && picked === null}
            >
              Look again
            </Button>
          </div>
        </form>
      )}
      {question.kind !== "moved" && (
        <Button
          look="quiet"
          size="small"
          className="mt-3 -ml-3"
          disabled={!allowed || run.busy !== null}
          onClick={() => answer("drop")}
        >
          Drop this one
        </Button>
      )}
      <Problem>{run.problem}</Problem>
    </Card>
  );
}

export function StopCard({ run, stop }: Props & { stop: Stop }) {
  return (
    <Card>
      <h2 className="text-title font-semibold">{stop.title}</h2>
      <p className="mt-2 text-ink-2">{stop.text}</p>
      {stop.canOverride && run.summary.status === "stopped" && (
        <Button
          className="mt-5"
          disabled={!canAct(run)}
          busy={run.busy === "carry_on"}
          onClick={() => run.act({ do: "carry_on" })}
        >
          Carry on anyway
        </Button>
      )}
      <Problem>{run.problem}</Problem>
    </Card>
  );
}

export function NoDraftCard({ run, noDraft }: Props & { noDraft: NoDraft }) {
  return (
    <Card>
      <h2 className="text-title font-semibold">{noDraft.title}</h2>
      <p className="mt-2 text-ink-2">{noDraft.text}</p>
      {noDraft.lookAgainOn && (
        <p className="mt-3 flex items-center gap-2 text-ink-2">
          <CalendarClock aria-hidden className="size-4 shrink-0" />
          {isDue(noDraft.lookAgainOn)
            ? "It's time for another look."
            : `This comes back to your desk on ${day(noDraft.lookAgainOn)}.`}
        </p>
      )}
      <Button
        look={
          noDraft.lookAgainOn && isDue(noDraft.lookAgainOn) ? "main" : "other"
        }
        className="mt-5"
        disabled={!canAct(run) || run.summary.status !== "no_draft"}
        busy={run.busy === "look_again"}
        onClick={() => run.act({ do: "look_again" })}
      >
        Look again now
      </Button>
      <AddNote run={run} />
      <Problem>{run.problem}</Problem>
    </Card>
  );
}

export function FailureCard({ run, message }: Props & { message: string }) {
  return (
    <Card>
      <h2 className="text-title font-semibold">This run broke off</h2>
      <p className="mt-2 text-ink-2">
        {message}
        {run.view.findings.length > 0 && " What was found so far is kept."}
      </p>
      <Button
        look="main"
        className="mt-5"
        disabled={!canAct(run)}
        busy={run.busy === "try_again"}
        onClick={() => run.act({ do: "try_again" })}
      >
        Try again from here
      </Button>
      <Problem>{run.problem}</Problem>
    </Card>
  );
}

/** What only the rep can see, such as a LinkedIn post, goes through the same checks. */
export function AddNote({ run }: Props) {
  const [text, setText] = useState("");
  const allowed =
    canAct(run) && ["ready", "no_draft"].includes(run.summary.status);
  return (
    <form
      className="mt-5 border-t border-rule pt-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await run.act({ do: "add_note", text })) setText("");
      }}
    >
      <label htmlFor="note" className="font-medium">
        Do you know something the web doesn't?
      </label>
      <p className="text-small text-ink-2">
        Paste a LinkedIn post, or a line from a call. It gets the same checks as
        everything else.
      </p>
      <textarea
        id="note"
        rows={3}
        value={text}
        disabled={!allowed}
        onChange={(event) => setText(event.target.value)}
        className={`${inputClass} mt-2 py-2`}
      />
      <Button
        type="submit"
        className="mt-2"
        disabled={!allowed || !text.trim()}
        busy={run.busy === "add_note"}
      >
        Look at this too
      </Button>
    </form>
  );
}
