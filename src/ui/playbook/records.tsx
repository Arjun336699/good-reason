"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import type { Contact } from "@/playbook/types";
import { day } from "../format";
import { Button, Field, inputClass, Problem } from "../kit";
import { send } from "../send";

type Standing = Contact["standing"];

const STANDINGS: Record<Standing, string> = {
  do_not_write: "Asked us not to write",
  customer: "Is a customer",
  open: "A colleague is in touch",
};

/** Stands in for the CRM: who we may not write to, and who already hears from us. */
export function Records({ initial }: { initial: Contact[] }) {
  const [contacts, setContacts] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async (id: string) => {
    const sent = await send<{ contacts: Contact[] }>(
      "DELETE",
      `/api/contacts/${id}`,
    );
    setProblem(sent.ok ? null : sent.problem);
    if (sent.ok) setContacts(sent.answer.contacts);
  };

  return (
    <section>
      <h2 className="flex min-h-8 items-center text-title font-semibold">
        Our records
      </h2>
      <p className="mt-0.5 text-ink-2">
        These stand in for your CRM. Every run checks them first, before it
        looks anything up.
      </p>
      <ul className="mt-4 divide-y divide-line/40 border-y border-line/40">
        {contacts.map((contact) => (
          <li key={contact.id} className="flex items-start gap-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {contact.name === "*"
                  ? `Everyone at ${contact.company}`
                  : contact.name}
                {contact.name !== "*" && (
                  <span className="font-normal text-ink-2">
                    , {contact.company}
                  </span>
                )}
              </p>
              <p
                className={
                  contact.standing === "do_not_write"
                    ? "text-stop"
                    : "text-ink-2"
                }
              >
                {standingOf(contact)}
              </p>
              {contact.note && (
                <p className="text-small text-ink-3">{contact.note}</p>
              )}
            </div>
            <Button
              look="faint"
              size="small"
              className="-mt-1 px-2!"
              aria-label={`Remove ${contact.name === "*" ? contact.company : contact.name}`}
              onClick={() => remove(contact.id)}
            >
              <X aria-hidden className="size-4" />
            </Button>
          </li>
        ))}
        {contacts.length === 0 && (
          <li className="py-3 text-ink-2">
            Nobody is on record, so every run goes ahead.
          </li>
        )}
      </ul>
      <Problem>{problem}</Problem>
      {adding ? (
        <AddRecord
          onAdded={(next) => {
            setContacts(next);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button className="mt-4" size="small" onClick={() => setAdding(true)}>
          <Plus aria-hidden className="size-4" />
          Add someone
        </Button>
      )}
    </section>
  );
}

function standingOf({ standing, owner, lastTouch }: Contact): string {
  if (standing === "do_not_write") return "Asked us not to write";
  if (standing === "customer") return "Customer";
  return owner ? `${owner} wrote on ${day(lastTouch)}` : "Free to write to";
}

function AddRecord({
  onAdded,
  onCancel,
}: {
  onAdded: (contacts: Contact[]) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [standing, setStanding] = useState<Standing>("do_not_write");
  const [owner, setOwner] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="mt-4 animate-arrive space-y-3 rounded-sheet bg-sheet p-4 shadow-sheet"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const sent = await send<{ contacts: Contact[] }>(
          "POST",
          "/api/contacts",
          { name: name.trim() || "*", company, standing, owner, note },
        );
        setBusy(false);
        if (sent.ok) onAdded(sent.answer.contacts);
        else setProblem(sent.problem);
      }}
    >
      <Field label="Name" hint="empty means everyone there">
        <input
          className={inputClass}
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field label="Company">
        <input
          className={inputClass}
          value={company}
          required
          maxLength={200}
          onChange={(event) => setCompany(event.target.value)}
        />
      </Field>
      <Field label="What we know">
        <select
          className={inputClass}
          value={standing}
          onChange={(event) => setStanding(event.target.value as Standing)}
        >
          {Object.entries(STANDINGS).map(([value, words]) => (
            <option key={value} value={value}>
              {words}
            </option>
          ))}
        </select>
      </Field>
      {standing === "open" && (
        <Field label="Which colleague">
          <input
            className={inputClass}
            value={owner}
            required
            maxLength={200}
            onChange={(event) => setOwner(event.target.value)}
          />
        </Field>
      )}
      <Field label="Note" hint="if it helps">
        <input
          className={inputClass}
          value={note}
          maxLength={200}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" look="main" size="small" busy={busy}>
          Add
        </Button>
        <Button look="quiet" size="small" onClick={onCancel}>
          Cancel
        </Button>
        <Problem>{problem}</Problem>
      </div>
    </form>
  );
}
