import type { ProofPoint } from "@/playbook/types";
import type { Cost } from "./cost";

/**
 * The words this app thinks in. Shared by the process, the database and the screens,
 * so nothing in this file may import server code.
 */

export const STEPS = [
  "records",
  "person",
  "news",
  "proof",
  "reason",
  "draft",
  "review",
] as const;
export type Step = (typeof STEPS)[number];

export type RunStatus =
  | "queued"
  | "working"
  | "question" // waits for an answer from the rep
  | "ready" // a draft waits for review
  | "no_draft" // looked, and found no good reason to write
  | "stopped" // our own records said no, or the rep dropped it
  | "approved"
  | "skipped"
  | "failed";

/** The process is busy with it, or will be soon. */
export const isGoing = (status: RunStatus): boolean =>
  status === "queued" || status === "working";

/** What the rep types in, or one row of an uploaded list. */
export type Prospect = {
  name: string;
  company: string;
  role: string;
  /** Anything the rep already knows: a pasted post, a link, a remark. */
  note: string;
};

export type Source = {
  url: string;
  /** What the site is called. Google's links to what it found don't show where they lead. */
  site?: string;
  quote: string | null;
  /** True only when code found the quote in a second reading of the page. */
  checked: boolean;
};

export type Person = {
  name: string;
  firstName: string;
  role: string;
  company: string;
  /** Other names pages use for the company, such as "Levi's" for Levi Strauss & Co. */
  companyAliases: string[];
  since: string | null;
  source: Source | null;
};

/** Who or what a finding is about, from most to least personal. */
export type About = "said_it" | "about_them" | "their_team" | "their_company";

export type Finding = {
  id: string; // F1, F2, …
  about: About;
  title: string;
  summary: string;
  quote: string;
  /** Null when the rep pasted the text. */
  url: string | null;
  publisher: string;
  date: string | null; // YYYY-MM-DD, YYYY-MM or YYYY
};

export type Proof = {
  id: string;
  ok: boolean;
  /** Why the finding was dropped, in plain words. */
  problem: string | null;
  /** The page didn't open, so what Google shows of it had to do. */
  fromGoogle?: true;
  /** Nobody could confirm the words. Bad news still calls for care then, without any proof. */
  unconfirmed?: true;
  /** The page shows that these are this person's own words. */
  ownWords?: true;
  /** The page has them say it, but a reporter may have put it into words. */
  aboutThem?: true;
  /** Where the date was confirmed. "none" means nobody could confirm it. */
  dateFrom: "page" | "rep" | "none";
};

export type Link = "names_it" | "makes_it_likely" | "none";

export type OffLimits =
  | "job_cuts"
  | "legal_trouble"
  | "money_trouble"
  | "security_breach"
  | "accident"
  | "scandal"
  | "health"
  | "family"
  | "politics";

export type Points = {
  story: number;
  link: number;
  fresh: number;
  total: number;
};

export type Judgement = {
  id: string;
  problemId: string | null;
  link: Link;
  why: string;
  offLimits: OffLimits | null;
  /** The words are new, but they tell how things were years ago. */
  longAgo?: true;
  points: Points;
  /** Null when the finding may be used as the reason to write. */
  ruledOut: string | null;
};

/** Recent bad news that the draft must stay away from, latest first. */
export type Caution = {
  news: { findingId: string; what: string; date: string | null }[];
  avoid: string[];
};

/** Words for AI tools, on a page or, without a url, in what the rep pasted. */
export type Trap = { url: string | null; site?: string; quote: string };

export type Sentence = {
  text: string;
  /** F1 = a finding, P1 = a proof point, "rep" = typed by the rep, null = no claim. */
  source: string | null;
  newParagraph?: boolean;
};

export type Check = {
  id: string;
  label: string;
  ok: boolean;
  detail: string | null;
};

export type ColdRead = {
  couldGoToAnyone: boolean;
  readsAs: "homework" | "sales" | "automated" | "flattery";
  toFix: string | null;
};

export type Draft = {
  version: number;
  reasonId: string;
  subject: string;
  greeting: string;
  sentences: Sentence[];
  signOff: string;
  /** The proof points it uses, as they were when it was written. */
  proofs: Pick<ProofPoint, "id" | "quote" | "url">[];
  checks: Check[];
  coldRead: ColdRead | null;
  /** What was wrong with the first attempt, when the process rewrote it. */
  rewroteBecause: string[];
  /** What the rep asked for, when the rep asked for a new version. */
  askedFor: string | null;
  editedByRep: boolean;
};

export type QuestionOption = {
  id: string;
  label: string;
  detail: string;
  url: string | null;
  site?: string;
};

export type Question = {
  kind: "moved" | "same_name" | "not_found";
  title: string;
  text: string;
  source: Source | null;
  options: QuestionOption[];
  /** Set when the rep may type a detail instead of picking an option. */
  textLabel: string | null;
};

export type NoDraft = {
  why: "nothing_found" | "too_weak" | "bad_time";
  title: string;
  text: string;
  bestId: string | null;
  lookAgainOn: string | null;
};

export type Stop = {
  title: string;
  text: string;
  /** The rep may carry on after a colleague's note, never after an opt-out. */
  canOverride: boolean;
  /** The rep stopped it, not the process. */
  byRep?: boolean;
};

export type EventBody =
  /** The prospect the way the rep typed it. Later steps may correct the name or the job. */
  | { kind: "asked"; prospect: Prospect }
  /** `keep` is set when the step adds to what an earlier look found. */
  | { kind: "step_started"; keep?: boolean }
  | {
      kind: "step_finished";
      result: string;
      tone: "good" | "ask" | "stop" | "plain";
    }
  | { kind: "prospect"; prospect: Prospect; why: string | null }
  | { kind: "search"; query: string }
  | { kind: "searched"; query: string; problem: string | null }
  /** Google's own links for a search. Whoever shows what it found has to show these too. */
  | { kind: "suggestions"; html: string }
  | { kind: "page"; url: string; site?: string; problem: string | null }
  /** The last answer didn't come, or was no good, so the same question went out again. */
  | { kind: "asked_again"; why: string }
  | { kind: "person"; person: Person }
  | { kind: "finding"; finding: Finding }
  | { kind: "proof"; proof: Proof }
  | { kind: "judged"; judgement: Judgement }
  | { kind: "picked"; id: string }
  | { kind: "caution"; caution: Caution }
  | { kind: "trap"; trap: Trap }
  /** `byReader` is set when the second Gemini turned the first attempt down, and not code. */
  | { kind: "writing"; attempt: number; problems: string[]; byReader?: boolean }
  /** A sentence of the draft as it comes in, before anything has checked it. */
  | { kind: "sentence"; index: number; sentence: Sentence }
  /** Code found nothing wrong, and the second Gemini has started to read. */
  | { kind: "reading" }
  | { kind: "draft"; draft: Draft }
  | { kind: "question"; question: Question }
  | { kind: "answer"; text: string }
  | { kind: "no_draft"; noDraft: NoDraft }
  | { kind: "stopped"; stop: Stop }
  | {
      kind: "decision";
      decision: "approved" | "skipped";
      edited: boolean;
      reason: string | null;
    }
  | { kind: "failed"; message: string }
  | { kind: "retry" }
  /** What one question to Gemini came to. */
  | { kind: "cost"; cost: Cost };

export type RunEvent = {
  seq: number;
  at: string;
  step: Step;
  body: EventBody;
};

/** The run as a list needs it: one row, no detail. */
export type RunSummary = {
  id: string;
  status: RunStatus;
  /** The step it is at, or would go on with. */
  step: Step | null;
  prospect: Prospect;
  /** The reason in one line, or why there is no draft. */
  headline: string | null;
  /** The first sentence of the draft, for the list of outputs. */
  opening: string | null;
  /** How strong the reason is, out of 10. Null while there is none. */
  points: number | null;
  createdAt: string;
  finishedAt: string | null;
  workedMs: number;
  costUsd: number;
  approvedAsWritten: boolean | null;
  /** Set when there was no good reason to write, and another look makes sense later. */
  lookAgainOn: string | null;
};
