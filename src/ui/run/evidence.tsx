"use client";

import {
  ArrowUpRight,
  Ban,
  FileText,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { describeAge } from "@/process/rules/dates";
import { ENOUGH_POINTS, MOST_POINTS } from "@/process/rules/score";
import { linkToQuote, siteOf } from "@/process/rules/text";
import type { Finding, Judgement, Trap } from "@/process/types";
import type { ActivityView, FindingView, RunView } from "@/process/view";
import { count, day } from "../format";
import { Button, Spinner } from "../kit";
import { explainPoints, POINTS_POSSIBLE } from "../words";

/** Shared by the letter and the clippings: which source the pointer is on. */
export type Lit = { id: string | null; set: (id: string | null) => void };

type Props = {
  view: RunView;
  /** Footnote numbers of the draft on screen, by finding. */
  notes: Map<string, number>;
  lit: Lit;
  /** Set while the rep may choose another reason. */
  onUse: ((findingId: string) => void) | null;
};

export function Evidence({ view, notes, lit, onUse }: Props) {
  const { findings, activity, suggestions, traps, current } = view;
  const used = findings.filter((f) => !isOut(f));
  const out = findings.filter(isOut);
  const list = useGlide();

  return (
    <div className="space-y-5">
      {!hasEvidence(view) && (
        <p className="text-small text-ink-2">
          Every search and every page will be listed here.
        </p>
      )}
      {activity.length > 0 && (
        <Trail
          activity={activity}
          open={
            current === "person" || current === "news" || findings.length === 0
          }
        />
      )}
      {traps.map((trap) => (
        <TrapNote key={trap.url} trap={trap} />
      ))}
      <ul ref={list} className="space-y-4">
        {used.map((item) => (
          <Clipping
            key={item.finding.id}
            item={item}
            note={notes.get(item.finding.id)}
            lit={lit}
            onUse={onUse}
          />
        ))}
        {out.length > 0 && (
          <li data-id="out" className="pt-1 font-medium text-ink-2">
            Not used
          </li>
        )}
        {out.map((item) => (
          <LeftOut key={item.finding.id} item={item} onUse={onUse} />
        ))}
      </ul>
      {suggestions.length > 0 && <OnGoogle suggestions={suggestions} />}
    </div>
  );
}

/** False when there is nothing for the middle column, such as a stop at the first step. */
export const hasEvidence = (view: RunView) =>
  view.activity.length > 0 || view.findings.length > 0 || view.traps.length > 0;

const isOut = ({ state }: FindingView) =>
  state === "ruled_out" || state === "dropped";

/** Where the process looked. Open while it is looking, folded away afterwards. */
function Trail({
  activity,
  open,
}: {
  activity: ActivityView[];
  open: boolean;
}) {
  const searches = activity.filter((a) => a.kind === "search").length;
  const pages = activity.filter((a) => a.kind === "page");
  const read = pages.filter((a) => a.ok).length;
  const closed = pages.length - read;
  return (
    <details open={open} className="group text-small">
      <summary className="w-fit text-ink-2 hover:text-ink">
        {[
          count(searches, "search", "searches"),
          `${count(read, "page")} read`,
          closed > 0 && `${closed} couldn't be opened`,
        ]
          .filter(Boolean)
          .join(", ")}
      </summary>
      <ul className="mt-2 space-y-1.5 border-l border-rule pl-3">
        {activity.map((item) => (
          <li key={item.key} className="flex animate-arrive items-start gap-2">
            <TrailMark item={item} />
            <span className="min-w-0 flex-1 truncate text-ink-2">
              {item.url ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-you hover:underline"
                >
                  {item.text}
                </a>
              ) : (
                item.text
              )}
            </span>
            <span className="shrink-0 text-ink-3">{item.note}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function TrailMark({ item }: { item: ActivityView }) {
  const look = "mt-0.5 size-3.5 shrink-0 text-ink-3";
  if (item.ok === null) return <Spinner className={look} />;
  if (item.kind === "search") return <Search aria-hidden className={look} />;
  if (item.ok) return <FileText aria-hidden className={look} />;
  return <Ban aria-hidden className={look} />;
}

/**
 * Google asks whoever shows what its search found to show its own links as well, and to
 * leave them as they are. In a frame their styles stay apart from ours, and no script runs.
 */
function OnGoogle({ suggestions }: Pick<RunView, "suggestions">) {
  return (
    <section aria-label="More on Google" className="space-y-2">
      {suggestions.map(({ html }) => (
        <iframe
          key={html}
          title="Searches to go on with"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<base target="_blank">${html}`}
          className="h-16 w-full"
        />
      ))}
    </section>
  );
}

function TrapNote({ trap }: { trap: Trap }) {
  return (
    <section className="flex animate-arrive gap-3 rounded-sheet bg-sheet p-4 shadow-sheet">
      <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-stop" />
      <div className="min-w-0">
        <p className="font-medium">
          {trap.url ? siteOf(trap.url, trap.site) : "The pasted text"} talks to
          AI tools. That part was ignored.
        </p>
        <p className="mt-1 font-quote text-lead text-ink-2">“{trap.quote}”</p>
      </div>
    </section>
  );
}

function Clipping({
  item,
  note,
  lit,
  onUse,
}: {
  item: FindingView;
  note: number | undefined;
  lit: Lit;
  onUse: Props["onUse"];
}) {
  const { finding, judgement, proof, state } = item;
  const picked = state === "picked";
  const isLit = lit.id === finding.id;
  return (
    <li
      data-id={finding.id}
      id={`finding-${finding.id}`}
      onPointerEnter={() => note && lit.set(finding.id)}
      onPointerLeave={() => lit.set(null)}
      className={`animate-arrive scroll-mt-6 rounded-sheet bg-sheet p-5 transition-shadow duration-200 ${isLit ? "shadow-[0_0_0_2px_var(--color-you)]" : picked ? "shadow-lifted" : "shadow-sheet"}`}
    >
      <div className="flex items-start gap-3">
        <h2 className="flex-1 font-semibold">{finding.title}</h2>
        {note && <NoteNumber n={note} />}
      </div>
      <Quote item={item} />
      <Origin finding={finding} />
      {proof?.fromGoogle && (
        <p className="text-small text-ink-3">
          The site keeps AI tools out, so this was checked against what Google
          shows of the page.
        </p>
      )}
      {judgement && (
        <Verdict finding={finding} judgement={judgement} picked={picked} />
      )}
      {onUse && state === "possible" && (
        <Button size="small" className="mt-4" onClick={() => onUse(finding.id)}>
          Write about this instead
        </Button>
      )}
    </li>
  );
}

export function NoteNumber({ n }: { n: number }) {
  return (
    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-you-soft text-small font-semibold text-you tabular-nums">
      <span className="sr-only">Footnote </span>
      {n}
    </span>
  );
}

function Quote({ item: { finding, proof } }: { item: FindingView }) {
  return (
    <blockquote className="mt-2 font-quote text-[1.1875rem] leading-7">
      “
      <span className={proof?.ok ? "marked drawn" : ""}>
        {finding.quote.replace(/^[“"]|[”"]$/g, "")}
      </span>
      ”
    </blockquote>
  );
}

function Origin({
  finding,
  children,
}: {
  finding: Finding;
  children?: ReactNode;
}) {
  return (
    <p className="mt-2 flex flex-wrap gap-x-2 text-small text-ink-3">
      <span>
        {[finding.publisher, finding.date && day(finding.date)]
          .filter(Boolean)
          .join(", ")}
      </span>
      {finding.url && (
        <PageLink url={linkToQuote(finding.url, finding.quote)}>
          See it on the page
        </PageLink>
      )}
      {children}
    </p>
  );
}

export function PageLink({ url, children }: { url: string; children: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 text-you hover:underline"
    >
      {children}
      <ArrowUpRight aria-hidden className="size-3.5" />
    </a>
  );
}

/** Why this finding stands where it stands: ten little boxes, and what filled them. */
function Verdict({
  finding,
  judgement,
  picked,
}: {
  finding: Finding;
  judgement: Judgement;
  picked: boolean;
}) {
  const { points } = judgement;
  const words = [
    ...explainPoints(points),
    finding.date ? describeAge(finding.date, new Date()) : "date unknown",
  ];
  return (
    <div className="mt-4 animate-arrive border-t border-rule pt-3">
      <div className="flex items-center gap-3">
        <Score points={points} />
        <span className="text-small font-medium">
          {points.total} of {MOST_POINTS}
        </span>
        {picked && (
          <span className="ml-auto rounded-full bg-ink px-2.5 py-0.5 text-small font-medium text-sheet">
            The reason
          </span>
        )}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-1 text-small text-ink-2">
        {words.map((word, i) => (
          <span key={word}>
            {word}
            {i < words.length - 1 && " ·"}
          </span>
        ))}
      </p>
      {judgement.why && <p className="mt-1.5">{judgement.why}</p>}
    </div>
  );
}

function Score({ points }: { points: Judgement["points"] }) {
  return (
    <span
      role="img"
      aria-label={`${points.total} of ${MOST_POINTS} points. ${ENOUGH_POINTS} are needed.`}
      className="flex gap-1.5"
    >
      {(["story", "link", "fresh"] as const).map((part) => (
        <span key={part} className="flex gap-0.5">
          {Array.from({ length: POINTS_POSSIBLE[part] }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: the boxes never move
              key={i}
              className={`h-2 w-2.5 rounded-[2px] ${i < points[part] ? "bg-ink" : "bg-rule"}`}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

/** Findings that can't be used, with the reason in plain sight. */
function LeftOut({
  item,
  onUse,
}: {
  item: FindingView;
  onUse: Props["onUse"];
}) {
  const { finding, judgement, proof, state } = item;
  const dropped = state === "dropped";
  const why = dropped ? proof?.problem : judgement?.ruledOut;
  const mayUse = onUse && judgement && !judgement.offLimits;
  return (
    <li
      data-id={finding.id}
      className="animate-arrive border-l-2 border-line/50 pl-4"
    >
      <h2 className="font-medium">{finding.title}</h2>
      <p className="font-quote text-[1.0625rem] leading-6 text-ink-2">
        “
        <span className={dropped ? "struck" : ""}>
          {finding.quote.replace(/^[“"]|[”"]$/g, "")}
        </span>
        ”
      </p>
      <p
        className={`mt-1 flex items-center gap-1.5 text-small ${dropped || judgement?.offLimits ? "text-stop" : "text-ink-2"}`}
      >
        <X aria-hidden className="size-3.5 shrink-0" />
        {why}
      </p>
      <Origin finding={finding}>
        {mayUse && (
          <button
            type="button"
            className="text-you hover:underline"
            onClick={() => onUse(finding.id)}
          >
            Write about it anyway
          </button>
        )}
      </Origin>
    </li>
  );
}

/** Cards slide to their new place when the order changes, so the eye can follow them. */
function useGlide() {
  const list = useRef<HTMLUListElement>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, number>();
    for (const card of list.current?.children ?? []) {
      if (!(card instanceof HTMLElement) || !card.dataset.id) continue;
      const top = card.offsetTop;
      const was = tops.current.get(card.dataset.id);
      now.set(card.dataset.id, top);
      if (was !== undefined && was !== top && !still) {
        card.animate(
          [{ transform: `translateY(${was - top}px)` }, { transform: "none" }],
          { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
        );
      }
    }
    tops.current = now;
  });
  return list;
}
