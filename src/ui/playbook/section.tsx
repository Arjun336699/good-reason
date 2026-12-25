"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Problem } from "../kit";

/** One part of the playbook: something to read, until someone wants to change it. */
export function Section({
  title,
  about,
  children,
  form,
}: {
  title: string;
  about?: string;
  children: ReactNode;
  form: (close: () => void) => ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // The keyboard goes where the eye goes: into the first field, and back to "Edit".
  useEffect(() => {
    if (editing) {
      sheet.current
        ?.querySelector<HTMLElement>("input, textarea")
        ?.focus({ preventScroll: true });
    } else if (wasEditing.current) edit.current?.focus({ preventScroll: true });
    wasEditing.current = editing;
  }, [editing]);

  return (
    <section>
      <div className="flex min-h-8 items-center gap-2">
        <h2 className="text-title font-semibold">{title}</h2>
        {!editing && (
          <Button
            ref={edit}
            look="quiet"
            size="small"
            aria-label={`Edit: ${title}`}
            onClick={() => setEditing(true)}
          >
            Edit
          </Button>
        )}
      </div>
      {about && <p className="mt-0.5 max-w-[44rem] text-ink-2">{about}</p>}
      <div ref={sheet} className="mt-4 rounded-sheet bg-sheet shadow-sheet">
        {editing ? form(() => setEditing(false)) : children}
      </div>
    </section>
  );
}

/** The form works on a copy, so that Cancel costs nothing. */
export function EditForm({
  save,
  close,
  children,
}: {
  /** Gives back what is wrong, or null once it is saved. */
  save: () => Promise<string | null>;
  close: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="p-5 sm:p-6"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const wrong = await save();
        setBusy(false);
        setProblem(wrong);
        if (!wrong) close();
      }}
    >
      {children}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button type="submit" look="main" busy={busy}>
          Save
        </Button>
        <Button look="quiet" onClick={close}>
          Cancel
        </Button>
        <Problem>{problem}</Problem>
      </div>
    </form>
  );
}

/** The rows of a list while someone is editing it. */
export function useRows<T extends { id: string }>(initial: T[]) {
  const [rows, setRows] = useState(initial);
  return {
    rows,
    change: (id: string, part: Partial<T>) =>
      setRows((now) =>
        now.map((row) => (row.id === id ? { ...row, ...part } : row)),
      ),
    remove: (id: string) =>
      setRows((now) => now.filter((row) => row.id !== id)),
    add: (row: T) => setRows((now) => [...now, row]),
  };
}
