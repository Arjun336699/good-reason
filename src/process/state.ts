import type {
  Caution,
  Draft,
  Finding,
  Judgement,
  Person,
  Proof,
} from "./types";

/**
 * What a run knows so far. Saved after every stage, so a run that is cut off, or that
 * waits a day for the rep's answer, carries on from the last finished stage.
 */
export type Stage =
  | "records"
  | "person"
  | "news"
  | "proof"
  | "reason"
  | "draft";

export type RunState = {
  /** The stage to do next. Null when the run is waiting for the rep, or is over. */
  next: Stage | null;
  /** The rep said "carry on anyway" to our own records. */
  recordsOverridden: boolean;
  email: string | null;
  person: Person | null;
  /** People the rep can choose from while a question is open. */
  candidates: Person[];
  /** Who took over the old job, when the prospect has moved. */
  successor: { name: string; role: string; company: string } | null;
  findings: Finding[];
  proofs: Proof[];
  judgements: Judgement[];
  caution: Caution | null;
  reasonId: string | null;
  /** Only read what the rep pasted, because the web search is already done. */
  pastedOnly: boolean;
  /** What the rep asked to change in the draft. */
  request: string | null;
  drafts: Draft[];
  /** When there was no good reason to write: the day another look makes sense. */
  lookAgainOn: string | null;
};

/** Everything the rep has asked to change so far, this time included. */
export function requestsIn({ drafts, request }: RunState): string[] {
  return [...drafts.map((draft) => draft.askedFor), request].filter(
    (text) => text !== null,
  );
}

export function newState(): RunState {
  return {
    next: "records",
    recordsOverridden: false,
    email: null,
    person: null,
    candidates: [],
    successor: null,
    findings: [],
    proofs: [],
    judgements: [],
    caution: null,
    reasonId: null,
    pastedOnly: false,
    request: null,
    drafts: [],
    lookAgainOn: null,
  };
}
