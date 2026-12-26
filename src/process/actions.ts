import "server-only";
import { EventLog, type Progress, type Run, saveRun } from "@/store/runs";
import { addContact, getPlaybook } from "@/store/workspace";
import { readBody } from "./letter";
import { checkDraft } from "./rules/draft-checks";
import { ownWordsIn } from "./rules/score";
import { newState, requestsIn, type Stage } from "./state";
import { proofsUsed } from "./steps/draft";
import type { Draft, EventBody, Prospect, RunStatus, Step } from "./types";

/**
 * What a person can do to a run. Each action checks that the run is still in a state where
 * it makes sense, writes down what was decided, and puts the run back in line if there is
 * more work to do.
 */

/** Every word of a note is read again with each call, and paid for. */
const MOST_NOTE = 20_000;

/** The rep asked for something that no longer fits, for example from an old browser tab. */
export class NotNow extends Error {}

export type Action =
  | { do: "answer"; option: string | null; text: string }
  | { do: "carry_on" }
  | { do: "use_reason"; findingId: string }
  | { do: "ask_for_change"; text: string }
  | { do: "add_note"; text: string }
  | { do: "edit"; subject: string; body: string }
  | { do: "approve" }
  | { do: "skip"; reason: string }
  | { do: "stop" }
  | { do: "try_again" }
  | { do: "look_again" };

export async function act(run: Run, action: Action): Promise<void> {
  switch (action.do) {
    case "answer":
      return answer(run, action.option, action.text);
    case "carry_on":
      return carryOn(run);
    case "use_reason":
      return switchReason(run, action.findingId);
    case "ask_for_change":
      return askForChange(run, action.text);
    case "add_note":
      return addNote(run, action.text);
    case "edit":
      return edit(run, action.subject, action.body);
    case "approve":
      return approve(run);
    case "skip":
      return skip(run, action.reason);
    case "stop":
      return stop(run);
    case "try_again":
      return tryAgain(run);
    case "look_again":
      return lookAgain(run);
  }
}

/** Saves the change first. Only when that worked is it written in the run's history. */
async function record(
  run: Run,
  from: RunStatus[],
  progress: Progress,
  events: [Step, EventBody][],
): Promise<void> {
  if (!(await saveRun(run.id, { ...progress, resetAttempts: true }, from))) {
    throw new NotNow("This run has moved on. The page now shows where it is.");
  }
  const log = await EventLog.open(run.id, from.includes("working") ? 1000 : 0);
  for (const [step, body] of events) log.add(step, body);
  await log.flush();
}

const goOn = (
  run: Run,
  next: Stage,
  change: Partial<Run["state"]> = {},
): Progress => ({
  status: "queued",
  state: { ...run.state, ...change, next },
});

async function answer(
  run: Run,
  option: string | null,
  text: string,
): Promise<void> {
  const { candidates, successor } = run.state;

  if (option === "drop") {
    return record(
      run,
      ["question"],
      { status: "stopped", headline: "Dropped by you" },
      [
        ["person", { kind: "answer", text: "Drop this one" }],
        [
          "person",
          {
            kind: "stopped",
            stop: {
              title: "Dropped by you",
              text: "Nobody gets an email.",
              canOverride: false,
              byRep: true,
            },
          },
        ],
      ],
    );
  }

  if (option === "successor" && successor) {
    const prospect: Prospect = {
      name: successor.name,
      company: successor.company,
      role: successor.role,
      note: "",
    };
    return record(
      run,
      ["question"],
      {
        ...goOn(run, "records", {
          candidates: [],
          successor: null,
          recordsOverridden: false,
        }),
        prospect,
      },
      [
        [
          "person",
          { kind: "answer", text: `Write to ${successor.name} instead` },
        ],
        [
          "records",
          {
            kind: "prospect",
            prospect,
            why: `Took over from ${run.prospect.name}`,
          },
        ],
      ],
    );
  }

  const chosen = candidates[Number(option?.match(/^person-(\d+)$/)?.[1])];
  if (chosen) {
    const prospect: Prospect = {
      ...run.prospect,
      name: chosen.name,
      company: chosen.company,
      role: chosen.role,
    };
    return record(
      run,
      ["question"],
      {
        // Our records are checked again, because the company may be another one now.
        ...goOn(run, "records", {
          person: chosen,
          candidates: [],
          successor: null,
        }),
        prospect,
      },
      [
        [
          "person",
          { kind: "answer", text: `${chosen.name}, ${chosen.company}` },
        ],
        ["person", { kind: "person", person: chosen }],
        [
          "person",
          {
            kind: "step_finished",
            result: `${[chosen.role, chosen.company].filter(Boolean).join(", ")}. Picked by you`,
            tone: "good",
          },
        ],
        ["records", { kind: "prospect", prospect, why: null }],
      ],
    );
  }

  const detail = text.trim();
  if (!detail) throw new NotNow("Pick an option, or add a detail.");
  const prospect = withNote(run.prospect, detail);
  return record(
    run,
    ["question"],
    { ...goOn(run, "person", { candidates: [] }), prospect },
    [["person", { kind: "answer", text: detail }]],
  );
}

function carryOn(run: Run): Promise<void> {
  return record(
    run,
    ["stopped"],
    goOn(run, "records", { recordsOverridden: true }),
    [["records", { kind: "answer", text: "Carry on anyway" }]],
  );
}

async function switchReason(run: Run, findingId: string): Promise<void> {
  const judgement = run.state.judgements.find((j) => j.id === findingId);
  if (!judgement || judgement.offLimits) {
    throw new NotNow("This finding can't be the reason to write.");
  }
  const finding = run.state.findings.find((f) => f.id === findingId);
  return record(
    run,
    ["ready", "no_draft", "skipped"],
    goOn(run, "draft", { reasonId: findingId, request: null }),
    [
      ["reason", { kind: "answer", text: `Use “${finding?.title}” instead` }],
      ["reason", { kind: "picked", id: findingId }],
    ],
  );
}

async function askForChange(run: Run, text: string): Promise<void> {
  const request = text.trim();
  if (!request) throw new NotNow("Say what should change.");
  return record(run, ["ready"], goOn(run, "draft", { request }), [
    ["review", { kind: "answer", text: request }],
  ]);
}

/** Text the rep pastes later goes through the same proof and scoring as everything else. */
async function addNote(run: Run, text: string): Promise<void> {
  const note = text.trim();
  if (!note) throw new NotNow("Paste something first.");
  return record(
    run,
    ["ready", "no_draft"],
    {
      ...goOn(run, "news", { pastedOnly: true, request: null }),
      prospect: withNote(run.prospect, note),
    },
    [["news", { kind: "answer", text: note }]],
  );
}

function withNote(prospect: Prospect, more: string): Prospect {
  const note = [prospect.note, more].filter(Boolean).join("\n\n");
  if (note.length > MOST_NOTE) {
    throw new NotNow("That is more text than one prospect can hold.");
  }
  return { ...prospect, note };
}

async function edit(run: Run, subject: string, body: string): Promise<void> {
  const last = run.state.drafts.at(-1);
  const { person, judgements, findings, caution } = run.state;
  if (!last || !person) throw new NotNow("There is no draft to edit.");

  const sentences = readBody(body, last.sentences);
  if (sentences.length === 0) throw new NotNow("The draft can't be empty.");
  const usable = judgements.filter((j) => !j.offLimits).map((j) => j.id);
  const changed: Draft = {
    ...last,
    version: last.version + 1,
    subject: subject.trim(),
    sentences,
    proofs: proofsUsed(sentences, last.proofs),
    checks: checkDraft(
      { subject: subject.trim(), sentences },
      {
        reasonId: last.reasonId,
        findings: findings.filter((f) => usable.includes(f.id)),
        ownWords: ownWordsIn(judgements),
        playbook: await getPlaybook(run.workspaceId),
        person,
        caution,
        requests: requestsIn(run.state),
      },
    ),
    coldRead: null,
    rewroteBecause: [],
    askedFor: null,
    editedByRep: true,
  };
  return record(
    run,
    ["ready"],
    {
      state: { ...run.state, drafts: [...run.state.drafts, changed] },
      opening: sentences[0].text,
    },
    [["review", { kind: "draft", draft: changed }]],
  );
}

async function approve(run: Run): Promise<void> {
  const last = run.state.drafts.at(-1);
  if (!last) throw new NotNow("There is no draft to approve.");
  const edited = run.state.drafts.some(
    (d) => d.editedByRep || d.askedFor !== null,
  );
  await record(
    run,
    ["ready"],
    { status: "approved", approvedAsWritten: !edited },
    [
      [
        "review",
        { kind: "decision", decision: "approved", edited, reason: null },
      ],
    ],
  );
  // From now on step 1 knows that we wrote to this person.
  const { sender } = await getPlaybook(run.workspaceId);
  await addContact(run.workspaceId, {
    name: run.prospect.name,
    company: run.prospect.company,
    email: run.state.email,
    standing: "open",
    owner: sender.name,
    lastTouch: new Date().toISOString().slice(0, 10),
    note: `Approved here: “${last.subject}”.`,
  });
}

function skip(run: Run, reason: string): Promise<void> {
  return record(run, ["ready"], { status: "skipped" }, [
    [
      "review",
      {
        kind: "decision",
        decision: "skipped",
        edited: false,
        reason: reason.trim() || null,
      },
    ],
  ]);
}

function stop(run: Run): Promise<void> {
  const step: Step = run.state.next ?? "review";
  return record(
    run,
    ["queued", "working", "question"],
    { status: "stopped", headline: "Stopped by you" },
    [
      [
        step,
        {
          kind: "stopped",
          stop: {
            title: "Stopped by you",
            text: "Nobody gets an email.",
            canOverride: false,
            byRep: true,
          },
        },
      ],
    ],
  );
}

function tryAgain(run: Run): Promise<void> {
  const next = run.state.next ?? "records";
  return record(run, ["failed"], goOn(run, next), [[next, { kind: "retry" }]]);
}

/** Starts over for someone we had no good reason to write to. The news may be different now. */
function lookAgain(run: Run): Promise<void> {
  return record(
    run,
    ["no_draft"],
    { status: "queued", state: newState(), headline: null },
    [["records", { kind: "retry" }]],
  );
}
