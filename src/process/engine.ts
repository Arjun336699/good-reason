import "server-only";
import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import type { Playbook } from "@/playbook/types";
import {
  claimNext,
  EventLog,
  HEARTBEAT_MS,
  type Progress,
  type Run,
  renewLease,
  saveRun,
  triedTooOften,
} from "@/store/runs";
import { addSpend, BROKEN_OFF_USD, holdBudget, NO_ROOM } from "@/store/spend";
import { getPlaybook, listContacts } from "@/store/workspace";
import type { Cost } from "./cost";
import { type Activity, type Answer, ask, GeminiProblem } from "./gemini";
import { greeting } from "./letter";
import { addDays } from "./rules/dates";
import { checkDraft } from "./rules/draft-checks";
import { LOOK_AGAIN_DAYS, ownWordsIn } from "./rules/score";
import { markSkipped, pageKey } from "./rules/text";
import { lineForAi } from "./rules/traps";
import { type RunState, requestsIn, type Stage } from "./state";
import { type Copied, copyFrom, type ToCopy } from "./steps/copy";
import {
  claimsIn,
  coldReadAnswer,
  coldReadChecks,
  coldReadPrompt,
  coldReadSystem,
  type DraftBrief,
  draftAnswer,
  draftPrompt,
  draftSystem,
  problemsOf,
  proofsUsed,
  rewritePrompt,
  signOff,
  toColdRead,
  toSentence,
  toSentences,
} from "./steps/draft";
import {
  apart,
  isInterview,
  NewsAnswer,
  newsPrompt,
  newsSystem,
  pastedOnlyPrompt,
  readInFull,
  toFinding,
} from "./steps/news";
import {
  basisOf,
  confirm,
  decidePerson,
  foundNobody,
  PersonAnswer,
  personPrompt,
  personSystem,
  secondLookPrompt,
} from "./steps/person";
import { prove } from "./steps/proof";
import {
  explainNoDraft,
  findCaution,
  judge,
  pickReason,
  type ReasonAnswer,
  reasonAnswer,
  reasonPrompt,
  reasonSystem,
  worthJudging,
} from "./steps/reason";
import { checkRecords } from "./steps/records";
import type {
  Draft,
  Finding,
  Person,
  Proof,
  Prospect,
  RunStatus,
  Step,
} from "./types";

/**
 * Runs the steps in order. Each stage reads the state, does its work, and says what comes
 * next. The state is saved after every stage, and everything that happens is written down
 * as an event, which is what the live view shows.
 */

/**
 * A server on Vercel is cut off after five minutes. Halfway through, this one hands over,
 * so that a stage it has started can always finish.
 */
const HAND_OVER_AFTER_MS = 150_000;

type Work = {
  run: Run;
  prospect: Prospect;
  state: RunState;
  playbook: Playbook;
  log: EventLog;
  today: Date;
  ask: typeof ask;
};

type Result = {
  state?: Partial<RunState>;
  prospect?: Prospect;
  next: Stage | null;
  /** Set when the run stops here, for now or for good. */
  settle?: { status: RunStatus; headline: string; opening?: string };
};

const STAGES: Record<Stage, (work: Work) => Promise<Result>> = {
  records,
  person,
  news,
  proof,
  reason,
  draft,
};

/**
 * Works through one desk's waiting runs. The answer says whether time ran out first, so
 * that some may still be waiting.
 */
export async function workOnDesk(
  workspaceId: string,
  handOverAt = Date.now() + HAND_OVER_AFTER_MS,
): Promise<boolean> {
  const worker = async () => {
    do {
      const run = await claimNext(workspaceId);
      if (!run) return false;
      await workOnRun(run, handOverAt);
    } while (Date.now() < handOverAt);
    return true;
  };
  // Two lanes at most. claimNext makes sure that they never take the same run.
  const ranOutOfTime = await Promise.all([worker(), worker()]);
  return ranOutOfTime.includes(true);
}

async function workOnRun(run: Run, handOverAt: number): Promise<void> {
  const log = await EventLog.open(run.id);
  const cancel = new AbortController();
  const heartbeat = setInterval(() => {
    renewLease(run.id)
      .then((alive) => {
        if (!alive) cancel.abort();
      })
      .catch((error) => console.error("Lease not renewed", error));
  }, HEARTBEAT_MS);

  let { state, prospect } = run;
  let giveBack: (() => Promise<void>) | null = null;
  let mark = Date.now();
  const save = (progress: Progress) => {
    const addWorkedMs = Date.now() - mark;
    mark = Date.now();
    // "from" keeps a run that the rep stopped meanwhile from coming back to life.
    return saveRun(run.id, { ...progress, addWorkedMs }, ["working"]);
  };

  try {
    if (triedTooOften(run)) {
      throw new GeminiProblem("This run was cut off several times.");
    }
    giveBack = await holdBudget();
    if (!giveBack) throw new GeminiProblem(NO_ROOM);
    const playbook = await getPlaybook(run.workspaceId);

    while (state.next) {
      const stage = state.next;
      const result = await STAGES[stage]({
        run,
        prospect,
        state,
        playbook,
        log,
        today: new Date(),
        ask: askAndCount(run.id, stage, log, cancel.signal),
      });
      state = { ...state, ...result.state, next: result.next };
      prospect = result.prospect ?? prospect;
      await log.flush();
      const handOver = state.next !== null && Date.now() >= handOverAt;
      const saved = await save({
        state,
        prospect,
        ...result.settle,
        handOver,
      });
      if (!saved || handOver) return;
    }
  } catch (error) {
    if (cancel.signal.aborted) return;
    if (!(error instanceof GeminiProblem))
      console.error("Run failed", run.id, error);
    const message =
      error instanceof GeminiProblem
        ? error.message
        : "Something went wrong on our side.";
    log.add(state.next ?? "review", { kind: "failed", message });
    await log.flush().catch(() => {});
    await save({ status: "failed", headline: message });
  } finally {
    clearInterval(heartbeat);
    await giveBack?.();
    if (cancel.signal.aborted) await addSpend(BROKEN_OFF_USD);
  }
}

/** Every call goes through here, so no cost is ever left out, not even a failed one. */
function askAndCount(
  runId: string,
  step: Step,
  log: EventLog,
  signal: AbortSignal,
): typeof ask {
  const count = async (cost: Cost) => {
    if (cost.usd === 0) return;
    log.add(step, { kind: "cost", cost });
    await Promise.all([
      saveRun(runId, { addCost: cost.usd }),
      addSpend(cost.usd),
    ]);
  };
  return async <Schema extends z.ZodType>(
    question: Parameters<typeof ask<Schema>>[0],
  ): Promise<Answer<z.infer<Schema>>> => {
    try {
      const answer = await ask({
        ...question,
        signal,
        onRetry: (why) => log.add(step, { kind: "asked_again", why }),
      });
      await count(answer.cost);
      return answer;
    } catch (error) {
      if (error instanceof GeminiProblem) await count(error.cost);
      throw error;
    }
  };
}

// 1. Our records

async function records({
  run,
  prospect,
  state,
  playbook,
  log,
  today,
}: Work): Promise<Result> {
  log.add("records", { kind: "step_started", keep: state.person !== null });
  const contacts = await listContacts(run.workspaceId);
  const { stop, result, email } = checkRecords(
    prospect,
    contacts,
    us(playbook),
    today,
  );

  if (stop && !(stop.canOverride && state.recordsOverridden)) {
    log.add("records", { kind: "step_finished", result, tone: "stop" });
    log.add("records", { kind: "stopped", stop });
    return { next: null, settle: { status: "stopped", headline: stop.title } };
  }
  log.add("records", {
    kind: "step_finished",
    result: stop ? `${result}. You chose to carry on` : result,
    tone: "good",
  });
  return { state: { email }, next: state.person ? "news" : "person" };
}

// 2. The person

async function person(work: Work): Promise<Result> {
  const { run, prospect, state, playbook, log, today } = work;
  log.add("person", { kind: "step_started" });
  const lookUp = async (prompt: string) => {
    const { value } = await work.ask({
      system: personSystem,
      prompt,
      schema: PersonAnswer,
      effort: "low",
      web: "search",
      onActivity: (activity) => log.add("person", activity),
    });
    return value;
  };
  let value = await lookUp(personPrompt(prospect, today));
  if (!value.move && foundNobody(value)) {
    value = await lookUp(secondLookPrompt(prospect, today));
  }
  let decision = decidePerson(prospect, value);
  const basis = basisOf(prospect, decision);
  const [copied] = basis ? await secondReading(work, "person", basis) : [];
  if (copied) decision = confirm(decision, copied);

  if (decision.question) {
    log.add("person", {
      kind: "step_finished",
      result: decision.result,
      tone: "ask",
    });
    log.add("person", { kind: "question", question: decision.question });
    const { move } = value;
    return {
      state: {
        candidates: decision.candidates,
        successor: move?.successor
          ? { ...move.successor, company: move.from_company }
          : null,
      },
      next: null,
      settle: { status: "question", headline: decision.question.title },
    };
  }

  const found = decision.person;
  log.add("person", { kind: "person", person: found });
  log.add("person", {
    kind: "step_finished",
    result: decision.result,
    tone: "good",
  });

  const settled: Prospect = {
    ...prospect,
    name: found.name,
    company: found.company,
    role: found.role,
  };
  if (!state.recordsOverridden) {
    // The web may have another name or company than the list, so our records get a second look.
    const contacts = await listContacts(run.workspaceId);
    if (checkRecords(settled, contacts, us(playbook), today).stop) {
      return { state: { person: found }, prospect: settled, next: "records" };
    }
  }
  return { state: { person: found }, prospect: settled, next: "news" };
}

// 3. What's new

async function news(work: Work): Promise<Result> {
  const { prospect, state, playbook, log, today } = work;
  const who = known(state.person);
  const { pastedOnly } = state;
  // What an earlier look found stays, and new findings get the next numbers.
  const earlier = pastedOnly ? state.findings : [];
  const lastNumber = Math.max(0, ...earlier.map(({ id }) => +id.slice(1)));
  const shown: Finding[] = [];
  let number = lastNumber;
  const take = (raw: unknown): Finding[] => {
    const finding = toFinding(raw, `F${++number}`);
    if (!finding) return [];
    if (!isDeepStrictEqual(finding, shown[number])) {
      shown[number] = finding;
      log.add("news", { kind: "finding", finding });
    }
    return [finding];
  };
  const tell = (activity: Activity) => log.add("news", activity);

  log.add("news", { kind: "step_started", keep: pastedOnly });
  const { value } = await work.ask({
    system: newsSystem(playbook),
    prompt: pastedOnly
      ? pastedOnlyPrompt(who, prospect.note, today)
      : newsPrompt(who, prospect.note, today),
    schema: NewsAnswer,
    effort: pastedOnly ? "low" : "medium",
    web: pastedOnly ? undefined : "search",
    onItem: (entry, index) => {
      // A second version of the answer starts from the beginning.
      if (index === 0) number = lastNumber;
      // Nobody has read the interviews yet.
      if (!isInterview(entry)) take(entry);
    },
    onActivity: tell,
  });
  // What came in on the way may have been a first version. This is the last one.
  number = lastNumber;
  const others = [...value.changed, ...value.bad_news].flatMap(take);
  const interviews = await Promise.all(
    value.said_in_public.map((page) =>
      readInFull(page, who, playbook, today, work.ask, tell),
    ),
  );
  const quotes = interviews.flatMap(apart).flatMap(take);
  const findings = [...quotes, ...others].filter(isFirstWithItsQuote);
  const forAi = lineForAi(prospect.note);
  if (forAi) {
    log.add("news", { kind: "trap", trap: { url: null, quote: forAi } });
  }
  log.add("news", {
    kind: "step_finished",
    result:
      findings.length === 0
        ? "Nothing worth reporting"
        : `${count(findings.length, "finding")}${pastedOnly ? " in what you pasted" : ""}`,
    tone: "plain",
  });
  return {
    state: {
      findings: [...earlier, ...findings],
      proofs: pastedOnly ? state.proofs : [],
      pastedOnly: false,
    },
    next: "proof",
  };
}

/** Gemini may put the same words in two of its lists. */
const isFirstWithItsQuote = (
  { quote }: Finding,
  index: number,
  findings: Finding[],
) => findings.findIndex((other) => other.quote === quote) === index;

// 4. Proof

async function proof(work: Work): Promise<Result> {
  const { prospect, state, log, today } = work;
  const who = known(state.person);
  // What an earlier look has proven stays proven.
  const open = state.findings.filter(
    ({ id }) => !state.proofs.some((p) => p.id === id),
  );
  const proofs: Proof[] = [];
  const marked = new Map<string, Finding>();
  const check = (found: Finding, copied: Parameters<typeof prove>[2]) => {
    const quote = copied ? markSkipped(found.quote, copied.text) : found.quote;
    const finding = { ...found, quote };
    if (quote !== found.quote) {
      marked.set(found.id, finding);
      log.add("proof", { kind: "finding", finding });
    }
    const proof = prove(finding, who, copied, today);
    proofs.push(proof);
    log.add("proof", { kind: "proof", proof });
  };

  log.add("proof", { kind: "step_started", keep: state.proofs.length > 0 });
  const pages = Map.groupBy(open, ({ url }) => url && pageKey(url));
  const looks = await Promise.allSettled(
    [...pages.values()].map(async (findings) => {
      const { url, publisher: site } = findings[0];
      const quotes = findings.map(({ quote }) => quote);
      const pasted = { text: prospect.note, passages: [], fromGoogle: false };
      const copies =
        url === null
          ? quotes.map(() => pasted)
          : await secondReading(work, "proof", { url, site, quotes, who });
      for (const [index, finding] of findings.entries()) {
        check(finding, copies[index]);
      }
    }),
  );
  const broken = looks.find((look) => look.status === "rejected");
  if (broken) throw broken.reason;
  const proven = proofs.filter((p) => p.ok).length;
  log.add("proof", {
    kind: "step_finished",
    result:
      proofs.length === 0
        ? "No quotes to check"
        : `${proven} of ${count(proofs.length, "quote")} found word for word`,
    tone: proven > 0 ? "good" : "plain",
  });
  return {
    state: {
      findings: state.findings.map((found) => marked.get(found.id) ?? found),
      proofs: [...state.proofs, ...proofs],
    },
    next: "reason",
  };
}

// 5. The reason

async function reason(work: Work): Promise<Result> {
  const { state, playbook, log, today } = work;
  const who = known(state.person);
  const findings = worthJudging(state.findings, state.proofs);
  log.add("reason", { kind: "step_started" });

  let answer: ReasonAnswer = { findings: {}, words_to_avoid: [] };
  if (findings.length > 0) {
    ({ value: answer } = await work.ask({
      system: reasonSystem(playbook),
      prompt: reasonPrompt(who, findings, state.proofs, today),
      schema: reasonAnswer(findings, playbook),
      effort: "medium",
    }));
  }
  const judgements = judge(findings, state.proofs, answer, {
    who,
    playbook,
    today,
  });
  for (const judgement of judgements)
    log.add("reason", { kind: "judged", judgement });

  const caution = findCaution(findings, judgements, answer, today);
  if (caution) log.add("reason", { kind: "caution", caution });

  const best = pickReason(judgements);
  if (!best) {
    const lookAgainOn = addDays(today, LOOK_AGAIN_DAYS);
    const noDraft = explainNoDraft(
      who,
      state.findings,
      judgements,
      lookAgainOn,
    );
    log.add("reason", {
      kind: "step_finished",
      result: "No finding is strong enough",
      tone: "stop",
    });
    log.add("reason", { kind: "no_draft", noDraft });
    return {
      state: { judgements, caution, reasonId: null, lookAgainOn },
      next: null,
      settle: { status: "no_draft", headline: noDraft.title },
    };
  }

  log.add("reason", { kind: "picked", id: best.id });
  log.add("reason", {
    kind: "step_finished",
    result: `${best.points.total} of 10 points for the best one`,
    tone: "good",
  });
  return {
    state: { judgements, caution, reasonId: best.id },
    next: "draft",
  };
}

// 6. The draft

async function draft(work: Work): Promise<Result> {
  const { state, playbook, log, today } = work;
  const who = known(state.person);
  const chosen = state.findings.find((f) => f.id === state.reasonId);
  const judgement = state.judgements.find((j) => j.id === state.reasonId);
  if (!chosen || !judgement)
    throw new Error("The draft has no reason to rest on");

  const decent = state.judgements
    .filter((j) => !j.offLimits && !j.longAgo)
    .map((j) => j.id);
  const previous = state.drafts.at(-1) ?? null;
  const brief: DraftBrief = {
    person: who,
    reason: chosen,
    judgement,
    others: state.findings.filter(
      (f) => f.id !== chosen.id && decent.includes(f.id),
    ),
    ownWords: ownWordsIn(state.judgements),
    caution: state.caution,
    request: state.request ? { text: state.request, previous } : null,
    requests: requestsIn(state),
  };

  log.add("draft", { kind: "step_started" });
  const prompt = draftPrompt(brief, playbook, today);
  const version = (previous?.version ?? 0) + 1;
  const base = { version, askedFor: state.request };

  log.add("draft", { kind: "writing", attempt: 1, problems: [] });
  let written = await write(work, brief, prompt, { ...base, rewrite: false });
  const problems = problemsOf(written.checks, written.coldRead);
  if (problems.length > 0) {
    log.add("draft", {
      kind: "writing",
      attempt: 2,
      problems,
      byReader: written.coldRead !== null,
    });
    const second = await write(
      work,
      brief,
      rewritePrompt(prompt, written, problems),
      {
        ...base,
        rewrite: true,
      },
    );
    // Keep the first one if the rewrite made things worse.
    if (failures(second) <= failures(written)) written = second;
    written = { ...written, rewroteBecause: problems };
  }

  const failed = failures(written);
  log.add("draft", { kind: "draft", draft: written });
  log.add("draft", {
    kind: "step_finished",
    result: failed
      ? `Written, with ${count(failed, "thing")} to look at`
      : problems.length
        ? "Rewritten once, and passed every check"
        : "Passed every check",
    tone: failed ? "ask" : "good",
  });
  return {
    state: { drafts: [...state.drafts, written], request: null },
    next: null,
    settle: {
      status: "ready",
      headline: chosen.title,
      opening: written.sentences[0]?.text,
    },
  };
}

async function write(
  work: Work,
  brief: DraftBrief,
  prompt: string,
  {
    rewrite,
    ...base
  }: { version: number; askedFor: string | null; rewrite: boolean },
): Promise<Draft> {
  const { playbook, log } = work;
  const { value } = await work.ask({
    system: draftSystem(playbook),
    prompt,
    schema: draftAnswer(brief, playbook),
    effort: "medium",
    onItem: (raw, index) => {
      const sentence = toSentence(raw);
      if (sentence) log.add("draft", { kind: "sentence", index, sentence });
    },
  });
  const text = { subject: value.subject.trim(), sentences: toSentences(value) };
  const checks = checkDraft(text, {
    reasonId: brief.reason.id,
    findings: [brief.reason, ...brief.others],
    playbook,
    ownWords: brief.ownWords,
    person: brief.person,
    caution: brief.caution,
    requests: brief.requests,
  });
  const drafted: Draft = {
    ...base,
    ...text,
    reasonId: brief.reason.id,
    greeting: greeting(brief.person),
    signOff: signOff(playbook),
    proofs: proofsUsed(text.sentences, playbook.proofs),
    checks,
    coldRead: null,
    rewroteBecause: [],
    editedByRep: false,
  };
  // No point in a second opinion on a draft that has to be rewritten anyway.
  if (!rewrite && failures(drafted) > 0) return drafted;

  log.add("draft", { kind: "reading" });
  const claims = claimsIn(text.sentences, brief, playbook, work.today);
  const { value: read } = await work.ask({
    system: coldReadSystem,
    prompt: coldReadPrompt(brief, text, claims, work.today),
    schema: coldReadAnswer(claims),
    effort: "low",
  });
  return {
    ...drafted,
    checks: [...checks, ...coldReadChecks(read, claims)],
    coldRead: toColdRead(read),
  };
}

const failures = (d: Draft) => d.checks.filter((check) => !check.ok).length;

// Shared

/** Has a page read once more, and shows any line on it that tries to steer AI tools. */
async function secondReading(
  { ask, log }: Work,
  step: Step,
  page: ToCopy,
): Promise<(Copied | null)[]> {
  const copies = await copyFrom(page, ask, (activity) =>
    log.add(step, activity),
  );
  const [quote] = copies.flatMap((copied) => copied?.forAi ?? []);
  if (quote) {
    const { url, site } = page;
    log.add(step, { kind: "trap", trap: { url, site, quote } });
  }
  return copies;
}

function known(who: Person | null): Person {
  if (!who) throw new Error("This stage needs to know who the person is");
  return who;
}

const us = ({ sender, company }: Playbook) => ({ rep: sender.name, company });

function count(n: number, thing: string): string {
  return `${n} ${thing}${n === 1 ? "" : "s"}`;
}
