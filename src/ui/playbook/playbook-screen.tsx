"use client";

import { useState } from "react";
import { DEFAULT_PLAYBOOK } from "@/playbook/default";
import type { Contact, Playbook } from "@/playbook/types";
import { Button, Problem } from "../kit";
import { send } from "../send";
import { Problems, Proofs } from "./lists";
import { Records } from "./records";
import { Voice, WhoWeAre } from "./words";

/** Saves one part of the playbook. Gives back what is wrong, or null. */
export type Save = (part: Partial<Playbook>) => Promise<string | null>;

/** Everything the process knows about the seller, to read and to change. */
export function PlaybookScreen({
  initial,
  contacts,
}: {
  initial: Playbook;
  contacts: Contact[];
}) {
  const [playbook, setPlaybook] = useState(initial);
  const save: Save = async (part) => {
    const next = { ...playbook, ...part };
    const sent = await send("PUT", "/api/playbook", next);
    if (!sent.ok) return sent.problem;
    setPlaybook(next);
    return null;
  };
  const changed = inOrder(playbook) !== inOrder(DEFAULT_PLAYBOOK);

  return (
    <div className="pt-4">
      <h1 className="text-display font-bold">Playbook</h1>
      <p className="mt-2 max-w-[44rem] text-lead text-ink-2">
        What a new rep hears on day one. Every draft is written from this page,
        so what you change here changes the next one.
      </p>
      <div className="mt-8 grid grid-cols-1 items-start gap-x-12 gap-y-12 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-12">
          <WhoWeAre playbook={playbook} save={save} />
          <Problems playbook={playbook} save={save} />
          <Proofs playbook={playbook} save={save} />
          <Voice playbook={playbook} save={save} />
          {changed && <StartOver onDone={setPlaybook} />}
        </div>
        <Records initial={contacts} />
      </div>
    </div>
  );
}

/** The database hands fields back in an order of its own, so compare them sorted. */
function inOrder(value: unknown): string {
  return JSON.stringify(value, (_key, part) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort())
      : part,
  );
}

function StartOver({ onDone }: { onDone: (playbook: Playbook) => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!sure) {
    return (
      <Button look="faint" className="-ml-4" onClick={() => setSure(true)}>
        Go back to the original playbook
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="mr-2">This throws away your changes to this page.</p>
      <Button
        look="gone"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          const sent = await send<{ playbook: Playbook }>(
            "DELETE",
            "/api/playbook",
          );
          setBusy(false);
          if (sent.ok) onDone(sent.answer.playbook);
          else setProblem(sent.problem);
        }}
      >
        Throw them away
      </Button>
      <Button look="quiet" onClick={() => setSure(false)}>
        Keep them
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}
