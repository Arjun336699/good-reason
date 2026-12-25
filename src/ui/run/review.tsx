"use client";

import { Copy, CopyCheck, Mail, TriangleAlert } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { emailText } from "@/process/letter";
import { describeAge } from "@/process/rules/dates";
import type { Draft } from "@/process/types";
import { day } from "../format";
import { Button, buttonClass, inputClass, Problem, Spinner } from "../kit";
import { canAct } from "./outcome";
import type { FollowedRun } from "./use-run";

type Props = { run: FollowedRun; draft: Draft };

type ReviewProps = Props & {
  onEdit: () => void;
  /** False while there is bad news the rep hasn't thought about yet. */
  readWithCare: boolean;
};

/** Step 7. Nothing leaves this page unless a person says so, and even then they send it. */
export function Review({ run, draft, onEdit, readWithCare }: ReviewProps) {
  const { decision, decidedAt } = run.view;
  if (decision?.decision === "approved") {
    return <Approved run={run} draft={draft} at={decidedAt} />;
  }
  if (decision?.decision === "skipped") {
    return (
      <Foot>
        <p className="font-medium">Skipped</p>
        <p className="text-ink-2">
          {decision.reason ?? "No reason given."} Nobody gets an email.
        </p>
      </Foot>
    );
  }
  if (run.summary.status === "queued" || run.summary.status === "working") {
    return (
      <Foot>
        <p className="flex items-center gap-2 font-medium">
          <Spinner /> Working on a new version
        </p>
      </Foot>
    );
  }
  if (!run.mine) {
    return (
      <Foot>
        <p className="text-ink-2">
          You can look at this run. Only the person who started it can decide.
        </p>
      </Foot>
    );
  }
  return (
    <Decide
      run={run}
      draft={draft}
      onEdit={onEdit}
      readWithCare={readWithCare}
    />
  );
}

function Foot({ children }: { children: ReactNode }) {
  return <div className="border-t border-rule px-6 py-5">{children}</div>;
}

const CHANGES = ["Shorter", "Less formal", "Ask a different question"];
const REASONS = ["Not worth writing about", "Wrong person", "Wrong moment"];

function Decide({ run, draft, onEdit, readWithCare }: ReviewProps) {
  const [open, setOpen] = useState<"change" | "skip" | null>(null);
  const allowed = canAct(run) && run.busy === null;

  return (
    // Always in reach, however long the letter and its checks are.
    <div className="sticky bottom-0 rounded-b-sheet border-t border-rule bg-sheet px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <Button
          look="main"
          disabled={!allowed || !readWithCare}
          busy={run.busy === "approve"}
          onClick={() => run.act({ do: "approve" })}
        >
          Approve
        </Button>
        <Button disabled={!allowed} onClick={onEdit}>
          Edit
        </Button>
        <Button
          disabled={!allowed}
          aria-expanded={open === "change"}
          onClick={() => setOpen(open === "change" ? null : "change")}
        >
          Ask for a change
        </Button>
        <Button
          look="quiet"
          disabled={!allowed}
          aria-expanded={open === "skip"}
          onClick={() => setOpen(open === "skip" ? null : "skip")}
        >
          Skip
        </Button>
      </div>
      {open === "change" && (
        <SayWhat
          key={draft.version}
          label="What should change?"
          ideas={CHANGES}
          send="Write it again"
          busy={run.busy === "ask_for_change"}
          disabled={!allowed}
          onSend={(text) => run.act({ do: "ask_for_change", text })}
        />
      )}
      {open === "skip" && (
        <SayWhat
          label="Why not?"
          ideas={REASONS}
          send="Skip"
          busy={run.busy === "skip"}
          disabled={!allowed}
          onSend={(reason) => run.act({ do: "skip", reason })}
        />
      )}
      {!readWithCare && (
        <p className="mt-2 text-small text-ink-2">
          Approve opens once you have ticked the box above the letter.
        </p>
      )}
      <Problem>{run.problem}</Problem>
    </div>
  );
}

/** A few likely answers to click, and room for another one. */
function SayWhat({
  label,
  ideas,
  send,
  busy,
  disabled,
  onSend,
}: {
  label: string;
  ideas: string[];
  send: string;
  busy: boolean;
  disabled: boolean;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const id = useId();
  return (
    <form
      className="mt-4 animate-arrive"
      onSubmit={(event) => {
        event.preventDefault();
        onSend(text);
      }}
    >
      <label htmlFor={id} className="text-small font-medium">
        {label}
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {ideas.map((idea) => (
          <Button
            key={idea}
            size="small"
            disabled={disabled}
            onClick={() => onSend(idea)}
          >
            {idea}
          </Button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          id={id}
          className={inputClass}
          placeholder="Or say it in your own words"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" busy={busy} disabled={disabled || !text.trim()}>
          {send}
        </Button>
      </div>
    </form>
  );
}

/** Bad news at the company: the draft avoids it, and the rep has to know why. */
export function Careful({
  run,
  read,
  onRead,
}: {
  run: FollowedRun;
  read: boolean;
  onRead: () => void;
}) {
  const { caution, findings, person } = run.view;
  if (!caution) return null;
  const finding = findings.find(
    (f) => f.finding.id === caution.findingId,
  )?.finding;
  const when = finding?.date ? describeAge(finding.date, new Date()) : null;
  return (
    <div className="animate-arrive rounded-sheet bg-stop-soft px-6 py-4">
      <p className="flex items-start gap-2 font-semibold">
        <TriangleAlert
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-stop"
        />
        Handle with care
      </p>
      <p className="mt-1">
        {caution.what}
        {when && `, ${when}`}. The draft stays away from it. Read it the way{" "}
        {person?.firstName ?? "they"} would, right after that news.
      </p>
      <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="size-4 accent-you"
          checked={read}
          onChange={onRead}
        />
        I've read it that way
      </label>
    </div>
  );
}

function Approved({ run, draft, at }: Props & { at: string | null }) {
  const [email, setEmail] = useState(run.email ?? "");
  const [copied, setCopied] = useState(false);
  const id = useId();
  const text = emailText(draft);
  const mail = `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(text)}`;

  return (
    <Foot>
      <p className="font-semibold">Approved{at && ` on ${day(at)}`}</p>
      <p className="text-ink-2">
        Nothing has been sent. That last step is yours.
      </p>
      {run.mine && (
        <>
          <label htmlFor={id} className="mt-4 block text-small font-medium">
            Their email address
          </label>
          <input
            id={id}
            type="email"
            className={`${inputClass} mt-1.5`}
            placeholder="The app doesn't guess addresses"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={mail} className={buttonClass({ look: "main" })}>
              <Mail aria-hidden className="size-4" />
              Open in your mail app
            </a>
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(
                  `Subject: ${draft.subject}\n\n${text}`,
                );
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? (
                <CopyCheck aria-hidden className="size-4" />
              ) : (
                <Copy aria-hidden className="size-4" />
              )}
              {copied ? "Copied" : "Copy the email"}
            </Button>
          </div>
        </>
      )}
    </Foot>
  );
}
