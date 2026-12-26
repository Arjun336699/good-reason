"use client";

import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { Fragment, useState } from "react";
import {
  bodyOf,
  breakIntoParagraphs,
  greeting,
  paragraphsOf,
} from "@/process/letter";
import { hostOf, linkToQuote } from "@/process/rules/text";
import type { Draft, Finding, Person, Sentence } from "@/process/types";
import type { Writing } from "@/process/view";
import { count, day } from "../format";
import { Button, inputClass, Problem, Spinner } from "../kit";
import { type Lit, NoteNumber } from "./evidence";
import { Careful, Review } from "./review";
import type { FollowedRun } from "./use-run";

/** Numbers the sources in the order the letter leans on them, like footnotes. */
export function footnotes(draft: Draft | undefined): Map<string, number> {
  const notes = new Map<string, number>();
  for (const { source } of draft?.sentences ?? []) {
    if (source && source !== "rep" && !notes.has(source)) {
      notes.set(source, notes.size + 1);
    }
  }
  return notes;
}

type Props = {
  run: FollowedRun;
  /** The version on screen, and how to look at another one. */
  draft: Draft;
  onVersion: (version: number) => void;
  notes: Map<string, number>;
  lit: Lit;
};

export function Letter({ run, draft, onVersion, notes, lit }: Props) {
  const [editing, setEditing] = useState(false);
  const [read, setRead] = useState(false);
  const { drafts, prospect, caution } = run.view;
  const newest = draft === drafts.at(-1);
  const to = prospect ?? run.summary.prospect;
  const careful =
    caution !== null && run.summary.status === "ready" && run.mine;

  return (
    <div className="space-y-4">
      {careful && (
        <Careful run={run} read={read} onRead={() => setRead(!read)} />
      )}
      <article className="animate-arrive rounded-sheet bg-sheet shadow-lifted">
        <header className="border-b border-rule px-6 py-4">
          <div className="flex items-start gap-4">
            <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
              <dt className="text-ink-3">To</dt>
              <dd className="truncate">
                {run.email ?? [to.name, to.company].filter(Boolean).join(", ")}
              </dd>
              {!editing && (
                <>
                  <dt className="text-ink-3">Subject</dt>
                  <dd className="font-semibold">{draft.subject}</dd>
                </>
              )}
            </dl>
            {drafts.length > 1 && !editing && (
              <Versions drafts={drafts} draft={draft} onVersion={onVersion} />
            )}
          </div>
        </header>
        {editing ? (
          <Editor run={run} draft={draft} onDone={() => setEditing(false)} />
        ) : (
          <>
            <Body draft={draft} notes={notes} lit={lit} />
            <Sources
              draft={draft}
              findings={run.view.findings.map((f) => f.finding)}
              notes={notes}
              lit={lit}
            />
            <Checks draft={draft} />
            {newest ? (
              <Review
                run={run}
                draft={draft}
                onEdit={() => setEditing(true)}
                readWithCare={!careful || read}
              />
            ) : (
              <p className="border-t border-rule px-6 py-4 text-small text-ink-2">
                This is an older version.{" "}
                <button
                  type="button"
                  className="text-you hover:underline"
                  onClick={() => onVersion(drafts.length)}
                >
                  Go to the newest one
                </button>
              </p>
            )}
          </>
        )}
      </article>
    </div>
  );
}

function Versions({
  drafts,
  draft,
  onVersion,
}: {
  drafts: Draft[];
  draft: Draft;
  onVersion: (version: number) => void;
}) {
  const at = drafts.indexOf(draft) + 1;
  const arrow =
    "grid size-7 place-items-center rounded-control hover:bg-you-soft hover:text-you disabled:opacity-30 disabled:pointer-events-none";
  return (
    <div className="flex shrink-0 items-center text-small text-ink-2">
      <button
        type="button"
        aria-label="Older version"
        className={arrow}
        disabled={at === 1}
        onClick={() => onVersion(at - 1)}
      >
        <ChevronLeft aria-hidden className="size-4" />
      </button>
      Version {at} of {drafts.length}
      <button
        type="button"
        aria-label="Newer version"
        className={arrow}
        disabled={at === drafts.length}
        onClick={() => onVersion(at + 1)}
      >
        <ChevronRight aria-hidden className="size-4" />
      </button>
    </div>
  );
}

function Body({
  draft,
  notes,
  lit,
}: {
  draft: Draft;
  notes: Map<string, number>;
  lit: Lit;
}) {
  let index = 0;
  return (
    <div className="space-y-4 px-6 py-6 text-lead" key={draft.version}>
      <p>{draft.greeting}</p>
      {paragraphsOf(draft.sentences).map((paragraph) => (
        <p key={paragraph[0].text}>
          {paragraph.map((sentence, i) => (
            <Fragment key={sentence.text}>
              {i > 0 && " "}
              <Line
                sentence={sentence}
                delay={index++ * 160}
                note={sentence.source ? notes.get(sentence.source) : undefined}
                lit={lit}
              />
            </Fragment>
          ))}
        </p>
      ))}
      <p className="whitespace-pre-line">{draft.signOff}</p>
    </div>
  );
}

function Line({
  sentence: { text, source },
  delay,
  note,
  lit,
}: {
  sentence: Sentence;
  delay: number;
  note: number | undefined;
  lit: Lit;
}) {
  if (!note) return <span>{text}</span>;
  return (
    <span
      onPointerEnter={() => lit.set(source)}
      onPointerLeave={() => lit.set(null)}
      style={{ animationDelay: `${delay}ms` }}
      className={`animate-[arrive_300ms_both] rounded-[0.2em] transition-colors duration-150 ${lit.id === source ? "bg-you-soft" : ""}`}
    >
      {text}
      <sup className="ml-0.5 text-[0.7em] font-semibold text-you">{note}</sup>
    </span>
  );
}

/** What each footnote stands for, with a link to the very words. */
function Sources({
  draft,
  findings,
  notes,
  lit,
}: {
  draft: Draft;
  findings: Finding[];
  notes: Map<string, number>;
  lit: Lit;
}) {
  if (notes.size === 0) return null;
  return (
    <ol className="space-y-1.5 border-t border-rule px-6 py-4 text-small">
      {[...notes].map(([id, n]) => {
        const finding = findings.find((f) => f.id === id);
        const proof = draft.proofs.find((p) => p.id === id);
        const url = finding?.url ?? proof?.url ?? null;
        const quote = finding?.quote ?? proof?.quote ?? null;
        return (
          <li
            key={id}
            onPointerEnter={() => lit.set(id)}
            onPointerLeave={() => lit.set(null)}
            className="flex items-start gap-2.5"
          >
            <NoteNumber n={n} />
            <span className="min-w-0 pt-px text-ink-2">
              {finding
                ? [finding.publisher, finding.date && day(finding.date)]
                    .filter(Boolean)
                    .join(", ")
                : `Our own proof point, from ${hostOf(url ?? "")}`}
              {url && (
                <a
                  href={linkToQuote(url, quote)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open the source of footnote ${n}`}
                  className="ml-1 inline-flex translate-y-0.5 text-you"
                >
                  <ArrowUpRight aria-hidden className="size-3.5" />
                </a>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Checks({ draft }: { draft: Draft }) {
  const failed = draft.checks.filter((c) => !c.ok);
  const passed = draft.checks.filter((c) => c.ok);
  return (
    <div className="space-y-2 border-t border-rule px-6 py-4 text-small">
      {failed.map((check) => (
        <p key={check.id} className="flex items-start gap-2 text-stop">
          <X aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={3} />
          <span>{check.detail ?? check.label}</span>
        </p>
      ))}
      <details className="group">
        <summary className="w-fit text-ink-2 hover:text-ink">
          {failed.length === 0
            ? `Passed all ${count(passed.length, "check")}`
            : `Passed ${passed.length} of ${count(draft.checks.length, "check")}`}
        </summary>
        <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {passed.map((check) => (
            <li key={check.id} className="flex items-start gap-2 text-ink-2">
              <Check
                aria-hidden
                className="mt-0.5 size-3.5 shrink-0"
                strokeWidth={3}
              />
              {check.label}
            </li>
          ))}
        </ul>
      </details>
      {draft.rewroteBecause.length > 0 && (
        <p className="text-ink-2">
          This is the second try. The first was turned down:{" "}
          {draft.rewroteBecause.join(" ")}
        </p>
      )}
      {draft.askedFor && (
        <p className="text-ink-2">You asked for: “{draft.askedFor}”</p>
      )}
    </div>
  );
}

function Editor({
  run,
  draft,
  onDone,
}: {
  run: FollowedRun;
  draft: Draft;
  onDone: () => void;
}) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(bodyOf(draft.sentences));
  const unchanged =
    subject === draft.subject && body === bodyOf(draft.sentences);
  return (
    <form
      className="px-6 py-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await run.act({ do: "edit", subject, body })) onDone();
      }}
    >
      <label className="block text-small font-medium" htmlFor="subject">
        Subject
      </label>
      <input
        id="subject"
        className={`${inputClass} mt-1.5`}
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
      />
      <p className="mt-4 text-lead">{draft.greeting}</p>
      <textarea
        aria-label="The email"
        className={`${inputClass} mt-2 field-sizing-content min-h-40 py-3 text-lead`}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <p className="mt-2 text-lead whitespace-pre-line">{draft.signOff}</p>
      <div className="mt-5 flex items-center gap-2">
        <Button
          type="submit"
          look="main"
          disabled={unchanged}
          busy={run.busy === "edit"}
        >
          Save and check it again
        </Button>
        <Button look="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <Problem>{run.problem}</Problem>
    </form>
  );
}

/** The sheet before there is a finished draft on it. */
export function EmptySheet({ run }: { run: FollowedRun }) {
  const { writing, person, steps, answers } = run.view;
  const { status } = run.summary;
  const inLine =
    status === "queued" && steps[0].state === "waiting" && !answers.length;
  return (
    <section className="rounded-sheet bg-sheet/60 p-6 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      {writing ? (
        <AtWork writing={writing} />
      ) : (
        <p className="text-ink-2">
          {inLine
            ? "In line. Two prospects are worked on at a time."
            : "The draft comes here, once there is a proven reason to write."}
        </p>
      )}
      {writing && person && writing.sentences.length > 0 ? (
        <Pencil writing={writing} person={person} />
      ) : (
        <div aria-hidden className="mt-6 space-y-3">
          {["w-20", "w-full", "w-11/12", "w-4/5", "w-2/3"].map((width) => (
            <div
              key={width}
              className={`h-3 rounded-full bg-rule/70 ${width} ${writing ? "animate-pulse" : ""}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function AtWork({ writing }: { writing: Writing }) {
  const { attempt, problems, turnedDown, reading } = writing;
  return (
    <>
      <p className="flex items-center gap-2 font-medium">
        <Spinner />
        {reading
          ? "A second Claude is reading it"
          : attempt === 2
            ? "Writing it again"
            : "Writing"}
      </p>
      {turnedDown ? (
        <ul className="mt-2 space-y-1 text-small text-ink-2">
          {problems.map((problem) => (
            <li key={problem} className="flex items-start gap-2">
              <X
                aria-hidden
                className="mt-0.5 size-3.5 shrink-0 text-stop"
                strokeWidth={3}
              />
              {problem}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-small text-ink-2">
          It stays grey until it has passed every check.
        </p>
      )}
    </>
  );
}

/** The draft sentence by sentence, as Claude writes it. A version that didn't pass is struck out. */
function Pencil({ writing, person }: { writing: Writing; person: Person }) {
  const { sentences, turnedDown } = writing;
  return (
    <div className="mt-6 space-y-4 text-lead text-ink-3">
      <p>{greeting(person)}</p>
      {paragraphsOf(breakIntoParagraphs(sentences)).map((paragraph) => (
        <p key={paragraph[0].text}>
          {paragraph.map(({ text }, i) => (
            <Fragment key={text}>
              {i > 0 && " "}
              <span
                className={`animate-[arrive_300ms_both] ${turnedDown ? "struck" : ""}`}
              >
                {text}
              </span>
            </Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}
