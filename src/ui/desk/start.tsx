"use client";

import { Paperclip } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { EXAMPLES } from "@/playbook/examples";
import { MOST_AT_ONCE } from "@/process/limits";
import { readList } from "@/process/prospect-list";
import type { Prospect } from "@/process/types";
import { count } from "../format";
import { Button, Field, inputClass, Problem } from "../kit";
import { send } from "../send";

const EMPTY: Prospect = { name: "", company: "", role: "", note: "" };

type Props = {
  asked: Prospect;
  /** False as long as no Claude key is set. */
  canStart: boolean;
  /** Nothing was started from this desk yet, so the examples stand open. */
  isNew: boolean;
  /** Called when a list was started, so that the desk can show it at once. */
  onStarted: () => void;
};

/** The way in: one prospect, or a list from a spreadsheet. */
export function Start({ asked, canStart, isNew, onStarted }: Props) {
  const router = useRouter();
  const form = useRef<HTMLDivElement>(null);
  const [many, setMany] = useState(false);
  const [one, setOne] = useState(asked);
  const [list, setList] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // On a slow connection, someone may type before the page is awake. Keep what they typed.
  useLayoutEffect(() => {
    const fields = form.current?.querySelector("form");
    if (!fields) return;
    const typed = Object.fromEntries(new FormData(fields));
    setOne((one) => ({ ...one, ...typed }));
  }, []);

  const start = async (prospects: Prospect[]) => {
    setBusy(true);
    const sent = await send<{ ids: string[] }>("POST", "/api/runs", {
      prospects,
    });
    setBusy(false);
    setProblem(sent.ok ? null : sent.problem);
    if (!sent.ok) return;
    setOne(EMPTY);
    setList("");
    if (sent.answer.ids.length === 1)
      router.push(`/runs/${sent.answer.ids[0]}`);
    else {
      setMany(false);
      onStarted();
    }
  };

  const pick = (prospect: Prospect) => {
    flushSync(() => {
      setMany(false);
      setOne(prospect);
      setProblem(null);
    });
    // On a phone the form may be out of sight by now.
    form.current?.scrollIntoView({ block: "nearest" });
    form.current
      ?.querySelector<HTMLButtonElement>("[type=submit]")
      ?.focus({ preventScroll: true });
  };

  /** Cells from a spreadsheet: one row fills in the form, and more rows make a list. */
  const pasteCells = (text: string) => {
    const { prospects } = readList(text);
    if (prospects.length === 1) return setOne(prospects[0]);
    setList(text);
    setMany(true);
  };

  return (
    <section>
      <h1 className="text-display font-bold">Who do you want to write to?</h1>
      <p className="mt-2 max-w-[44rem] text-lead text-ink-2">
        Good Reason looks for one true and recent thing that makes your email
        worth opening. If there isn't one, it tells you not to write.{" "}
        <Link
          href="/how-it-works"
          className="whitespace-nowrap text-you underline decoration-you/40 underline-offset-3 hover:decoration-you"
        >
          How it works
        </Link>
      </p>
      <div
        ref={form}
        className="mt-6 scroll-my-4 rounded-sheet bg-sheet p-5 shadow-lifted sm:p-6"
      >
        {many ? (
          <Many
            text={list}
            onText={setList}
            busy={busy}
            canStart={canStart}
            onStart={start}
            onSwitch={() => setMany(false)}
          />
        ) : (
          <One
            value={one}
            onChange={setOne}
            onPasteCells={pasteCells}
            busy={busy}
            canStart={canStart}
            onStart={() => start([one])}
            onSwitch={() => setMany(true)}
          />
        )}
        <Problem>{problem}</Problem>
        {!canStart && (
          <p className="mt-3 text-small text-ink-2">
            New runs need a Claude key, and none is set yet. In Vercel, add
            ANTHROPIC_API_KEY under Settings, Environment Variables, and
            redeploy.
          </p>
        )}
      </div>
      {isNew ? (
        <section aria-labelledby="examples" className="mt-6">
          <h2 id="examples" className="font-semibold">
            Or try one of these
          </h2>
          <Examples onPick={pick} />
        </section>
      ) : (
        <details className="mt-5 text-small">
          <summary className="w-fit text-ink-2 hover:text-ink">
            Or try one of these
          </summary>
          <Examples onPick={pick} />
        </details>
      )}
    </section>
  );
}

/** One prospect for each way a run can go. A click fills in the form, no more. */
function Examples({ onPick }: { onPick: (prospect: Prospect) => void }) {
  return (
    <ul className="mt-2 grid grid-cols-1 gap-x-10 text-body md:grid-cols-2 wide:grid-cols-3">
      {EXAMPLES.map(({ id, situation, prospect }) => (
        <li key={id} className="border-t border-line/40">
          <button
            type="button"
            className="group w-full py-2 text-left"
            onClick={() => onPick(prospect)}
          >
            <span className="block text-you group-hover:underline">
              {situation}
            </span>
            <span className="block text-small text-ink-2">
              {[prospect.name, prospect.role, prospect.company]
                .filter(Boolean)
                .join(", ")}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function One({
  value,
  onChange,
  onPasteCells,
  busy,
  canStart,
  onStart,
  onSwitch,
}: {
  value: Prospect;
  onChange: (value: Prospect) => void;
  onPasteCells: (text: string) => void;
  busy: boolean;
  canStart: boolean;
  onStart: () => void;
  onSwitch: () => void;
}) {
  const [more, setMore] = useState(false);
  const set = (part: Partial<Prospect>) => onChange({ ...value, ...part });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onStart();
      }}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.2fr_1.2fr_1fr]">
        <Field label="Name">
          <input
            className={inputClass}
            name="name"
            value={value.name}
            required
            maxLength={120}
            autoComplete="off"
            onChange={(event) => set({ name: event.target.value })}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text").trim();
              if (!/[\t\n]/.test(text)) return;
              event.preventDefault();
              onPasteCells(text);
            }}
          />
        </Field>
        <Field label="Company">
          <input
            className={inputClass}
            name="company"
            value={value.company}
            maxLength={160}
            autoComplete="off"
            onChange={(event) => set({ company: event.target.value })}
          />
        </Field>
        <Field label="Role" hint="if you know it">
          <input
            className={inputClass}
            name="role"
            value={value.role}
            maxLength={160}
            autoComplete="off"
            onChange={(event) => set({ role: event.target.value })}
          />
        </Field>
      </div>
      {(more || value.note) && (
        <Field
          label="What you already know"
          hint="a LinkedIn post, a link, a line from a call"
          className="mt-4 animate-arrive"
        >
          <textarea
            className={`${inputClass} py-2`}
            rows={3}
            maxLength={6000}
            value={value.note}
            onChange={(event) => set({ note: event.target.value })}
          />
        </Field>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          look="main"
          busy={busy}
          disabled={!canStart || !value.name.trim()}
        >
          Find a good reason
        </Button>
        {!more && !value.note && (
          <Button
            look="quiet"
            className="max-sm:-ml-3"
            onClick={() => setMore(true)}
          >
            Add what you already know
          </Button>
        )}
        <Button
          look="quiet"
          className="max-sm:-ml-3 sm:ml-auto"
          onClick={onSwitch}
        >
          Paste a list instead
        </Button>
      </div>
    </form>
  );
}

function Many({
  text,
  onText,
  busy,
  canStart,
  onStart,
  onSwitch,
}: {
  text: string;
  onText: (text: string) => void;
  busy: boolean;
  canStart: boolean;
  onStart: (prospects: Prospect[]) => void;
  onSwitch: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const { prospects, withoutName, doubles } = readList(text);
  const tooMany = prospects.length > MOST_AT_ONCE;
  const remarks = [
    withoutName.length > 0 &&
      `Left out ${withoutName.length === 1 ? `row ${withoutName[0]}, which has` : `rows ${withoutName.join(", ")}, which have`} no name.`,
    doubles > 0 && `Left out ${count(doubles, "double")}.`,
    tooMany && `${MOST_AT_ONCE} at once is the most.`,
  ].filter(Boolean);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onStart(prospects);
      }}
    >
      <Field
        label="Your list"
        hint="name, company, role, note. A header row may put them in any order"
      >
        <textarea
          className={`${inputClass} field-sizing-content max-h-80 min-h-32 py-2`}
          placeholder={"Dana Whitlock, Corvane Foods, CFO"}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onDrop={async (event) => {
            const dropped = event.dataTransfer.files[0];
            if (!dropped) return;
            event.preventDefault();
            onText(await dropped.text());
          }}
        />
      </Field>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          look="main"
          busy={busy}
          disabled={!canStart || prospects.length === 0 || tooMany}
        >
          {prospects.length === 0
            ? "Find good reasons"
            : `Look into ${count(prospects.length, "prospect")}`}
        </Button>
        <Button onClick={() => file.current?.click()}>
          <Paperclip aria-hidden className="size-4" />
          Open a CSV file
        </Button>
        <input
          ref={file}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          className="hidden"
          onChange={async (event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (chosen) onText(await chosen.text());
          }}
        />
        <Button
          look="quiet"
          className="max-sm:-ml-3 sm:ml-auto"
          onClick={onSwitch}
        >
          Just one prospect
        </Button>
      </div>
      {remarks.length > 0 && (
        <p className="mt-3 text-small text-ink-2">{remarks.join(" ")}</p>
      )}
    </form>
  );
}
