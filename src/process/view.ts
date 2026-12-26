import { byStrength } from "./rules/score";
import { siteOf } from "./rules/text";
import {
  type Caution,
  type Draft,
  type EventBody,
  type Finding,
  type Judgement,
  type NoDraft,
  type Person,
  type Proof,
  type Prospect,
  type Question,
  type RunEvent,
  type Sentence,
  STEPS,
  type Step,
  type Stop,
  type Trap,
} from "./types";

/**
 * Turns the list of events into what the screen shows. It is a plain function of the
 * events, so a live run, a finished run and a replay all look the same.
 */

export type StepState =
  | "waiting"
  | "running"
  | "done"
  | "needs_you"
  | "stopped"
  | "failed";

export type StepView = {
  id: Step;
  state: StepState;
  result: string | null;
  /** What just went wrong, while the same question is being asked again. */
  trouble: string | null;
  startedAt: string | null;
  tookMs: number | null;
};

export type FindingState =
  | "found" // quote not checked yet
  | "dropped" // couldn't be proven
  | "proven" // checked, not judged yet
  | "possible" // could be the reason
  | "ruled_out" // proven, but no reason to write
  | "picked";

export type FindingView = {
  finding: Finding;
  proof: Proof | null;
  judgement: Judgement | null;
  state: FindingState;
};

export type ActivityView = {
  key: string;
  step: Step;
  kind: "search" | "page";
  text: string;
  url: string | null;
  /** Null while it is still going on. */
  ok: boolean | null;
  note: string | null;
};

/** The draft while it is being worked on. Nothing in it counts as checked yet. */
export type Writing = {
  attempt: number;
  problems: string[];
  sentences: Sentence[];
  /** The sentences are still those of the first attempt, which didn't pass. */
  turnedDown: boolean;
  /** The second Gemini is reading it. */
  reading: boolean;
};

export type RunView = {
  steps: StepView[];
  /** The step that is working right now. */
  current: Step | null;
  prospect: Prospect | null;
  person: Person | null;
  activity: ActivityView[];
  /** Google's own links for the searches so far, to show as they are. */
  suggestions: { step: Step; html: string }[];
  findings: FindingView[];
  caution: Caution | null;
  traps: Trap[];
  writing: Writing | null;
  drafts: Draft[];
  question: Question | null;
  answers: { step: Step; text: string }[];
  noDraft: NoDraft | null;
  stop: Stop | null;
  decision: Extract<EventBody, { kind: "decision" }> | null;
  decidedAt: string | null;
  failure: string | null;
};

type Building = Omit<RunView, "findings" | "current"> & {
  found: Map<string, Finding>;
  proofs: Map<string, Proof>;
  judged: Map<string, Judgement>;
  pickedId: string | null;
};

export function buildView(events: RunEvent[]): RunView {
  const view: Building = {
    steps: STEPS.map((id) => ({
      id,
      state: "waiting",
      result: null,
      trouble: null,
      startedAt: null,
      tookMs: null,
    })),
    prospect: null,
    person: null,
    activity: [],
    suggestions: [],
    caution: null,
    traps: [],
    writing: null,
    drafts: [],
    question: null,
    answers: [],
    noDraft: null,
    stop: null,
    decision: null,
    decidedAt: null,
    failure: null,
    found: new Map(),
    proofs: new Map(),
    judged: new Map(),
    pickedId: null,
  };
  for (const event of events) apply(view, event);

  const { found, proofs, judged, pickedId, ...rest } = view;
  const current = view.steps.find((s) => s.state === "running")?.id ?? null;
  return {
    ...rest,
    current,
    // A search that broke off gets no answer any more.
    activity: view.activity.filter((a) => a.ok !== null || a.step === current),
    findings: sortFindings(
      [...found.values()].map((finding) =>
        toFindingView(finding, proofs, judged, pickedId),
      ),
    ),
  };
}

function apply(view: Building, { step, at, body }: RunEvent): void {
  const own = view.steps[STEPS.indexOf(step)];
  own.trouble = body.kind === "asked_again" ? body.why : null;
  switch (body.kind) {
    case "step_started":
      startStep(view, own, at, body.keep ?? false);
      break;
    case "step_finished":
      own.result = body.result;
      own.tookMs = own.startedAt
        ? Date.parse(at) - Date.parse(own.startedAt)
        : null;
      own.state =
        body.tone === "stop"
          ? "stopped"
          : body.tone === "ask" && step !== "draft"
            ? "needs_you"
            : "done";
      if (step === "proof") dropUnchecked(view);
      break;
    case "prospect":
      view.prospect = body.prospect;
      break;
    case "search":
      show(view, { step, kind: "search", text: body.query, ok: null });
      break;
    case "searched":
      show(view, {
        step,
        kind: "search",
        text: body.query,
        ok: body.problem === null,
        note: body.problem,
      });
      break;
    case "suggestions":
      if (!view.suggestions.some(({ html }) => html === body.html)) {
        view.suggestions.push({ step, html: body.html });
      }
      break;
    case "page":
      show(view, {
        step,
        kind: "page",
        text: siteOf(body.url, body.site),
        url: body.url,
        ok: body.problem === null,
        note: body.problem,
      });
      break;
    case "person":
      view.person = body.person;
      break;
    case "finding":
      view.found.set(body.finding.id, body.finding);
      break;
    case "proof":
      view.proofs.set(body.proof.id, body.proof);
      break;
    case "judged":
      view.judged.set(body.judgement.id, body.judgement);
      break;
    case "picked":
      view.pickedId = body.id;
      break;
    case "caution":
      view.caution = body.caution;
      break;
    case "trap":
      view.traps = [
        ...view.traps.filter((trap) => trap.url !== body.trap.url),
        body.trap,
      ];
      break;
    case "writing":
      view.writing = {
        attempt: body.attempt,
        problems: body.problems,
        sentences: view.writing?.sentences ?? [],
        turnedDown: body.problems.length > 0,
        reading: false,
      };
      break;
    case "sentence":
      if (!view.writing) break;
      view.writing = {
        ...view.writing,
        // The first sentence of a new attempt takes the place of the whole old one.
        sentences: [
          ...view.writing.sentences.slice(0, body.index),
          body.sentence,
        ],
        turnedDown: false,
      };
      break;
    case "reading":
      if (view.writing) view.writing = { ...view.writing, reading: true };
      break;
    case "draft":
      view.writing = null;
      view.drafts.push(body.draft);
      waitForReview(view, at);
      break;
    case "question":
      view.question = body.question;
      break;
    case "answer":
      view.question = null;
      view.answers.push({ step, text: body.text });
      break;
    case "no_draft":
      view.noDraft = body.noDraft;
      break;
    case "stopped":
      view.stop = body.stop;
      view.question = null;
      view.writing = null;
      own.state = "stopped";
      own.result ??= body.stop.title;
      break;
    case "decision": {
      view.decision = body;
      view.decidedAt = at;
      const review = view.steps[STEPS.indexOf("review")];
      review.state = "done";
      review.result = body.decision === "approved" ? "Approved" : "Skipped";
      break;
    }
    case "failed":
      view.failure = body.message;
      view.writing = null;
      own.state = "failed";
      own.result = body.message;
      break;
    case "retry":
      view.failure = null;
      break;
  }
}

/** Each search and page is listed once. When Gemini is asked again, it often repeats them. */
function show(
  { activity }: Building,
  now: Omit<ActivityView, "key" | "url" | "note"> &
    Partial<Pick<ActivityView, "url" | "note">>,
): void {
  const { step, kind, text, url = null, ok, note = null } = now;
  const known = activity.find(
    (a) =>
      a.step === step && a.kind === kind && a.text === text && a.url === url,
  );
  if (!known) {
    const key = `${step}-${activity.length}`;
    activity.push({ key, step, kind, text, url, ok, note });
  } else if (!known.ok) {
    Object.assign(known, { ok, note });
  }
}

/** Starting a step again also wipes everything that came after it. */
function startStep(
  view: Building,
  own: StepView,
  at: string,
  keep: boolean,
): void {
  const index = STEPS.indexOf(own.id);
  // Our records get a second look once the rep has said who the person is. Nothing that
  // was found about the person changes because of that.
  const onlyThis = own.id === "records" && keep;
  view.steps.forEach((s, i) => {
    if (i < index || (onlyThis && s !== own)) return;
    s.state = "waiting";
    s.result = null;
    s.startedAt = null;
    s.tookMs = null;
  });
  own.state = "running";
  own.startedAt = at;
  view.question = null;
  view.noDraft = null;
  view.stop = null;
  view.decision = null;
  view.decidedAt = null;
  view.failure = null;
  view.writing = null;
  if (onlyThis) return;

  if (index <= STEPS.indexOf("proof") && !keep) {
    const before = (item: { step: Step }) => STEPS.indexOf(item.step) < index;
    view.activity = view.activity.filter(before);
    view.suggestions = view.suggestions.filter(before);
    view.proofs.clear();
  }
  if (index <= STEPS.indexOf("news") && !keep) {
    view.found.clear();
    view.traps = [];
  }
  if (index <= STEPS.indexOf("person")) view.person = null;
  if (index <= STEPS.indexOf("reason")) {
    view.judged.clear();
    view.pickedId = null;
    view.caution = null;
  }
}

/** Gemini's last answer has been checked. What wasn't in it came from a first version. */
function dropUnchecked({ found, proofs }: Building): void {
  for (const id of found.keys()) if (!proofs.has(id)) found.delete(id);
}

function waitForReview(view: Building, at: string): void {
  const review = view.steps[STEPS.indexOf("review")];
  review.state = "needs_you";
  review.result = "Waiting for you";
  review.startedAt = at;
  review.tookMs = null;
  view.decision = null;
}

function toFindingView(
  finding: Finding,
  proofs: Map<string, Proof>,
  judged: Map<string, Judgement>,
  pickedId: string | null,
): FindingView {
  const proof = proofs.get(finding.id) ?? null;
  const judgement = judged.get(finding.id) ?? null;
  let state: FindingState = "found";
  if (proof) state = proof.ok ? "proven" : "dropped";
  if (judgement) state = judgement.ruledOut ? "ruled_out" : "possible";
  if (finding.id === pickedId) state = "picked";
  return { finding, proof, judgement, state };
}

const ORDER: Record<FindingState, number> = {
  picked: 0,
  possible: 1,
  proven: 2,
  found: 2,
  ruled_out: 3,
  dropped: 4,
};

/** The chosen reason first, then what else could work, then what can't. */
function sortFindings(findings: FindingView[]): FindingView[] {
  return findings
    .map((view, index) => ({ view, index }))
    .sort((a, b) => {
      const order = ORDER[a.view.state] - ORDER[b.view.state];
      if (order !== 0) return order;
      if (a.view.judgement && b.view.judgement) {
        const strength = byStrength(a.view.judgement, b.view.judgement);
        if (strength !== 0) return strength;
      }
      return a.index - b.index;
    })
    .map(({ view }) => view);
}
