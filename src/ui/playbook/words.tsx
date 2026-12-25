"use client";

import { useState } from "react";
import type { Playbook } from "@/playbook/types";
import { Field, inputClass } from "../kit";
import type { Save } from "./playbook-screen";
import { EditForm, Section } from "./section";

type Props = { playbook: Playbook; save: Save };

export function WhoWeAre({ playbook, save }: Props) {
  const { company, whatWeDo, sender } = playbook;
  return (
    <Section
      title="Who we are"
      form={(close) => (
        <WhoWeAreForm playbook={playbook} save={save} close={close} />
      )}
    >
      <div className="max-w-[44rem] p-5 sm:p-6">
        <p className="text-lead font-semibold">{company}</p>
        <p className="mt-1">{whatWeDo}</p>
        <p className="mt-3 text-ink-2">
          Emails come from {[sender.name, sender.title].join(", ")}.
        </p>
      </div>
    </Section>
  );
}

function WhoWeAreForm({
  playbook,
  save,
  close,
}: Props & { close: () => void }) {
  const [company, setCompany] = useState(playbook.company);
  const [whatWeDo, setWhatWeDo] = useState(playbook.whatWeDo);
  const [sender, setSender] = useState(playbook.sender);
  return (
    <EditForm close={close} save={() => save({ company, whatWeDo, sender })}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field label="Company">
          <input
            className={inputClass}
            value={company}
            required
            maxLength={200}
            onChange={(event) => setCompany(event.target.value)}
          />
        </Field>
        <Field label="Emails come from">
          <input
            className={inputClass}
            value={sender.name}
            required
            maxLength={200}
            onChange={(event) =>
              setSender({ ...sender, name: event.target.value })
            }
          />
        </Field>
        <Field label="Their title">
          <input
            className={inputClass}
            value={sender.title}
            maxLength={200}
            onChange={(event) =>
              setSender({ ...sender, title: event.target.value })
            }
          />
        </Field>
      </div>
      <Field label="What we do" className="mt-4">
        <textarea
          className={`${inputClass} field-sizing-content py-2`}
          value={whatWeDo}
          required
          maxLength={1500}
          onChange={(event) => setWhatWeDo(event.target.value)}
        />
      </Field>
    </EditForm>
  );
}

export function Voice({ playbook, save }: Props) {
  return (
    <Section
      title="How we sound"
      form={(close) => (
        <VoiceForm playbook={playbook} save={save} close={close} />
      )}
    >
      <div className="p-5 sm:p-6">
        <p className="max-w-[44rem]">{playbook.voice}</p>
        {playbook.neverSay.length > 0 && (
          <>
            <h3 className="mt-5 font-semibold">Never in a draft</h3>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-ink-2">
              {playbook.neverSay.map((phrase) => (
                <li key={phrase}>
                  <s className="struck no-underline">{phrase}</s>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Section>
  );
}

function VoiceForm({ playbook, save, close }: Props & { close: () => void }) {
  const [voice, setVoice] = useState(playbook.voice);
  const [neverSay, setNeverSay] = useState(playbook.neverSay.join("\n"));
  const phrases = [
    ...new Set(
      neverSay
        .split("\n")
        .map((phrase) => phrase.trim())
        .filter(Boolean),
    ),
  ];
  return (
    <EditForm
      close={close}
      save={() => save({ voice: voice.trim(), neverSay: phrases })}
    >
      <Field label="In a sentence or two">
        <textarea
          className={`${inputClass} field-sizing-content py-2`}
          value={voice}
          maxLength={1500}
          onChange={(event) => setVoice(event.target.value)}
        />
      </Field>
      <Field label="Never in a draft" hint="one on each line" className="mt-4">
        <textarea
          className={`${inputClass} py-2`}
          rows={10}
          value={neverSay}
          onChange={(event) => setNeverSay(event.target.value)}
        />
      </Field>
    </EditForm>
  );
}
