"use client";

import { ArrowUpRight, Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import type { Playbook, ProofPoint } from "@/playbook/types";
import { Button, Field, inputClass } from "../kit";
import type { Save } from "./playbook-screen";
import { EditForm, Section, useRows } from "./section";

type Props = { playbook: Playbook; save: Save };

export function Problems({ playbook, save }: Props) {
  return (
    <Section
      title="Problems we solve"
      about="And what each one looks like from the outside, so that the research knows what to look for."
      form={(close) => (
        <ProblemsForm playbook={playbook} save={save} close={close} />
      )}
    >
      <dl className="divide-y divide-rule">
        {playbook.problems.map((problem) => (
          <div
            key={problem.id}
            className="grid grid-cols-1 gap-x-8 gap-y-1 px-5 py-4 sm:px-6 md:grid-cols-[15rem_minmax(0,1fr)]"
          >
            <dt className="font-semibold">{problem.name}</dt>
            <dd className="max-w-[40rem] text-ink-2">{problem.signs}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function ProblemsForm({
  playbook,
  save,
  close,
}: Props & { close: () => void }) {
  const { rows, change, remove, add } = useRows(playbook.problems);
  const kept = new Set(rows.map((row) => row.id));
  return (
    <EditForm
      close={close}
      save={() =>
        save({
          problems: rows,
          proofs: playbook.proofs.map((proof) => ({
            ...proof,
            problemIds: proof.problemIds.filter((id) => kept.has(id)),
          })),
        })
      }
    >
      <ul className="space-y-6">
        {rows.map((row) => (
          <Row key={row.id} name={row.name} onRemove={() => remove(row.id)}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-[21rem_minmax(0,1fr)]">
              <Field label="Problem">
                <input
                  className={inputClass}
                  value={row.name}
                  required
                  maxLength={200}
                  onChange={(event) =>
                    change(row.id, { name: event.target.value })
                  }
                />
              </Field>
              <Field label="What it looks like from the outside">
                <textarea
                  className={`${inputClass} field-sizing-content py-2`}
                  value={row.signs}
                  maxLength={1500}
                  onChange={(event) =>
                    change(row.id, { signs: event.target.value })
                  }
                />
              </Field>
            </div>
          </Row>
        ))}
      </ul>
      <AddButton
        onClick={() => add({ id: crypto.randomUUID(), name: "", signs: "" })}
      >
        Add a problem
      </AddButton>
    </EditForm>
  );
}

export function Proofs({ playbook, save }: Props) {
  const nameOf = (id: string) =>
    playbook.problems.find((problem) => problem.id === id)?.name;
  return (
    <Section
      title="What we can prove"
      about="The only claims a draft may make about us, each with the words on our own site that back it up."
      form={(close) => (
        <ProofsForm playbook={playbook} save={save} close={close} />
      )}
    >
      {playbook.proofs.length === 0 && (
        <p className="p-5 text-ink-2 sm:p-6">
          Nothing yet. Until there is something here, drafts say what we do and
          claim no results.
        </p>
      )}
      <ul className="divide-y divide-rule">
        {playbook.proofs.map((proof) => (
          <li key={proof.id} className="px-5 py-4 sm:px-6">
            <p className="max-w-[44rem]">{proof.text}</p>
            {proof.quote && (
              <p className="mt-1.5 max-w-[44rem] font-quote text-lead">
                <span className="marked box-decoration-clone">
                  “{proof.quote}”
                </span>
              </p>
            )}
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-small text-ink-3">
              {proof.url && (
                <a
                  href={proof.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-you hover:underline"
                >
                  {new URL(proof.url).host.replace(/^www\./, "")}
                  <ArrowUpRight aria-hidden className="size-3.5" />
                </a>
              )}
              {proof.problemIds.map(nameOf).filter(Boolean).join(", ")}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ProofsForm({ playbook, save, close }: Props & { close: () => void }) {
  const { rows, change, remove, add } = useRows(playbook.proofs);
  return (
    <EditForm close={close} save={() => save({ proofs: rows })}>
      <ul className="space-y-8">
        {rows.map((row) => (
          <Row key={row.id} name={row.text} onRemove={() => remove(row.id)}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="What a draft may say">
                <textarea
                  className={`${inputClass} field-sizing-content py-2`}
                  value={row.text}
                  required
                  maxLength={1500}
                  onChange={(event) =>
                    change(row.id, { text: event.target.value })
                  }
                />
              </Field>
              <Field label="The words that back it up">
                <textarea
                  className={`${inputClass} field-sizing-content py-2`}
                  value={row.quote}
                  maxLength={1500}
                  onChange={(event) =>
                    change(row.id, { quote: event.target.value })
                  }
                />
              </Field>
              <Field label="Where they are" hint="a link">
                <input
                  type="url"
                  className={inputClass}
                  value={row.url}
                  maxLength={200}
                  onChange={(event) =>
                    change(row.id, { url: event.target.value })
                  }
                />
              </Field>
              <fieldset>
                <legend className="mb-1.5 text-small font-medium">
                  Goes with
                </legend>
                <div className="grid grid-cols-1 gap-1.5">
                  {playbook.problems.map((problem) => (
                    <label key={problem.id} className="flex gap-2 text-small">
                      <input
                        type="checkbox"
                        className="size-4 accent-you"
                        checked={row.problemIds.includes(problem.id)}
                        onChange={(event) =>
                          change(row.id, {
                            problemIds: event.target.checked
                              ? [...row.problemIds, problem.id]
                              : row.problemIds.filter(
                                  (id) => id !== problem.id,
                                ),
                          })
                        }
                      />
                      {problem.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </Row>
        ))}
      </ul>
      <AddButton
        onClick={() =>
          add({
            id: nextProofId(rows),
            problemIds: [],
            text: "",
            quote: "",
            url: "",
          })
        }
      >
        Add a proof point
      </AddButton>
    </EditForm>
  );
}

/** Drafts point at proof points by these ids, so a new one never takes an old one's place. */
function nextProofId(proofs: ProofPoint[]): string {
  const numbers = proofs.map((proof) => Number(proof.id.slice(1)) || 0);
  return `P${Math.max(0, ...numbers) + 1}`;
}

function Row({
  name,
  onRemove,
  children,
}: {
  name: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <div className="min-w-0 flex-1">{children}</div>
      <Button
        look="faint"
        size="small"
        className="mt-7 px-2!"
        aria-label={name ? `Remove: ${name}` : "Remove this one"}
        onClick={onRemove}
      >
        <X aria-hidden className="size-4" />
      </Button>
    </li>
  );
}

function AddButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button className="mt-6" size="small" onClick={onClick}>
      <Plus aria-hidden className="size-4" />
      {children}
    </Button>
  );
}
