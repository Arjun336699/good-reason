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
import { addSpend, holdBudget } from "@/store/spend";
import { getPlaybook, listContacts } from "@/store/workspace";
import { type Activity, type Answer, ask, ClaudeProblem } from "./claude";
import type { Cost } from "./cost";
import { greeting } from "./letter";
import { addDays } from "./rules/dates";
import { checkDraft } from "./rules/draft-checks";
import { LOOK_AGAIN_DAYS } from "./rules/score";
import { findPage, quoteIsOnPage } from "./rules/text";
import { type RunState, requestsIn, type Stage } from "./state";
import {
  ColdReadAnswer,
  coldReadChecks,
  coldReadPrompt,
  coldReadSystem,
  DraftAnswer,
  type DraftBrief,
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
  NEWS_WEB,
  NewsAnswer,
  newsPrompt,
  newsSystem,
  PASTED,
  pastedOnlyPrompt,
  toFinding,
} from "./steps/news";
import {
  decidePerson,
  PersonAnswer,
  personPrompt,
  personSystem,
} from "./steps/person";
import { findTraps, prove, type SourceText } from "./steps/proof";
import {
  explainNoDraft,
  findCaution,
  judge,
  pickReason,
  ReasonAnswer,
  reasonPrompt,
  reasonSystem,
} from "./steps/reason";
import { checkRecords } from "./steps/records";
import type {
  Draft,
  Finding,
  Person,
  Prospect,
  RunStatus,
  Step,
  Trap,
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
const RETRY_AFTER_MS = [1_500, 5_000];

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
      throw new ClaudeProblem("This run was cut off several times.");
    }
    giveBack = await holdBudget();
    if (!giveBack) {
      throw new ClaudeProblem(
        "Today's budget for research is used up. It starts again tomorrow.",
      );
    }
    const playbook = await getPlaybook(run.workspaceId);

    while (state.next) {
      const stage = state.next;
      const result = await withRetries(() =>
        STAGES[stage]({
          run,
          prospect,
          state,
          playbook,
          log,
          today: new Date(),
          ask: askAndCount(run.id, stage, log, cancel.signal),
        }),
      );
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
    if (!(error instanceof ClaudeProblem))
      console.error("Run failed", run.id, error);
    const message =
      error instanceof ClaudeProblem
        ? error.message
        : "Something went wrong on our side.";
    log.add(state.next ?? "review", { kind: "failed", message });
    await log.flush().catch(() => {});
    await save({ status: "failed", headline: message });
  } finally {
    clearInterval(heartbeat);
    // A call that is broken off still costs money, and nobody says how much. What was
    // held back for this run then counts as spent.
    if (!cancel.signal.aborted) await giveBack?.();
  }
}

/** A dropped connection or a busy moment is worth another try. A wrong key isn't. */
async function withRetries<T>(stage: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await stage();
    } catch (error) {
      const wait = RETRY_AFTER_MS[attempt];
      const retry = error instanceof ClaudeProblem && error.worthRetrying;
      if (!retry || wait === undefined) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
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
      const answer = await ask({ ...question, signal });
      await count(answer.cost);
      return answer;
    } catch (error) {
      if (error instanceof ClaudeProblem) await count(error.cost);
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
  const answer = await work.ask({
    system: personSystem,
    prompt: personPrompt(prospect, today),
    schema: PersonAnswer,
    effort: "low",
    web: { searches: 3, pages: 3 },
    onActivity: (activity) => showActivity(log, "person", activity),
  });
  const decision = decidePerson(prospect, answer);

  if (decision.question) {
    log.add("person", {
      kind: "step_finished",
      result: decision.result,
      tone: "ask",
    });
    log.add("person", { kind: "question", question: decision.question });
    const { move } = answer.value;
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

// 3 and 4. What is new, and is it true?

async function news(work: Work): Promise<Result> {
  const { prospect, state, playbook, log, today } = work;
  const who = known(state.person);
  const { pastedOnly } = state;
  // Findings from an earlier look stay, and new ones get the next numbers.
  const earlier = pastedOnly ? state.findings : [];
  const found: Finding[] = [];
  const take = (raw: unknown, index: number) => {
    const finding = toFinding(raw, `F${earlier.length + index + 1}`);
    if (!finding || isDeepStrictEqual(finding, found[index])) return;
    found[index] = finding;
    log.add("news", { kind: "finding", finding });
  };

  log.add("news", { kind: "step_started", keep: pastedOnly });
  const answer = await work.ask({
    system: newsSystem(playbook),
    prompt: pastedOnly
      ? pastedOnlyPrompt(who, prospect.note, today)
      : newsPrompt(who, prospect.note, today),
    schema: NewsAnswer,
    effort: pastedOnly ? "low" : "medium",
    web: pastedOnly ? undefined : NEWS_WEB,
    list: { key: "findings", onItem: take },
    onActivity: (activity) => showActivity(log, "news", activity),
  });
  // What came in on the way may have been a first version. This is the last one.
  answer.value.findings.forEach(take);
  const findings = found.slice(0, answer.value.findings.length).filter(Boolean);
  log.add("news", {
    kind: "step_finished",
    result:
      findings.length === 0
        ? "Nothing worth reporting"
        : `${count(findings.length, "finding")}${pastedOnly ? " in what you pasted" : ` from ${count(answer.pages.length, "page")}`}`,
    tone: "plain",
  });

  log.add("proof", { kind: "step_started", keep: pastedOnly });
  const proofs = findings.map((finding) =>
    prove(finding, who, { ...answer, note: prospect.note }, today),
  );
  for (const proof of proofs) log.add("proof", { kind: "proof", proof });
  const traps = allTraps(answer, prospect.note);
  for (const trap of traps) log.add("proof", { kind: "trap", trap });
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
      findings: [...earlier, ...findings],
      proofs: [...(pastedOnly ? state.proofs : []), ...proofs],
      pastedOnly: false,
    },
    next: "reason",
  };
}

/** Lines for AI tools that either the code or Claude spotted, one for each text. */
function allTraps({ value, pages }: Answer<NewsAnswer>, note: string): Trap[] {
  const pasted: SourceText = { url: null, text: note };
  const texts = [...pages, pasted];
  const reported = value.text_for_ai.flatMap(({ url, quote }) => {
    const text = url === PASTED ? pasted : findPage(pages, url);
    return text && quoteIsOnPage(quote, text.text)
      ? [{ url: text.url, quote }]
      : [];
  });
  const byText = new Map<string | null, Trap>();
  for (const trap of [...findTraps(texts), ...reported]) {
    if (!byText.has(trap.url)) byText.set(trap.url, trap);
  }
  return [...byText.values()];
}

// 5. The reason

async function reason(work: Work): Promise<Result> {
  const { state, playbook, log, today } = work;
  const who = known(state.person);
  const proven = state.findings.filter((f) =>
    state.proofs.some((p) => p.id === f.id && p.ok),
  );
  log.add("reason", { kind: "step_started" });

  let answer: ReasonAnswer = { findings: [], words_to_avoid: [] };
  if (proven.length > 0) {
    ({ value: answer } = await work.ask({
      system: reasonSystem(playbook),
      prompt: reasonPrompt(who, proven, today),
      schema: ReasonAnswer,
      effort: "medium",
    }));
  }
  const judgements = judge(proven, state.proofs, answer, today);
  for (const judgement of judgements)
    log.add("reason", { kind: "judged", judgement });

  const caution = findCaution(proven, judgements, answer, today);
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

  const decent = state.judgements.filter((j) => !j.offLimits).map((j) => j.id);
  const previous = state.drafts.at(-1) ?? null;
  const brief: DraftBrief = {
    person: who,
    reason: chosen,
    judgement,
    others: state.findings.filter(
      (f) => f.id !== chosen.id && decent.includes(f.id),
    ),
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
    schema: DraftAnswer,
    effort: "medium",
    list: {
      key: "sentences",
      onItem: (raw, index) => {
        const sentence = toSentence(raw);
        if (sentence) log.add("draft", { kind: "sentence", index, sentence });
      },
    },
  });
  const text = { subject: value.subject.trim(), sentences: toSentences(value) };
  const checks = checkDraft(text, {
    reasonId: brief.reason.id,
    findings: [brief.reason, ...brief.others],
    playbook,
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
  const { value: read } = await work.ask({
    system: coldReadSystem,
    prompt: coldReadPrompt(brief, text, playbook, work.today),
    schema: ColdReadAnswer,
    effort: "low",
  });
  return {
    ...drafted,
    checks: [...checks, ...coldReadChecks(read)],
    coldRead: toColdRead(read),
  };
}

const failures = (d: Draft) => d.checks.filter((check) => !check.ok).length;

// Shared

function known(who: Person | null): Person {
  if (!who) throw new Error("This stage needs to know who the person is");
  return who;
}

const us = ({ sender, company }: Playbook) => ({ rep: sender.name, company });

function count(n: number, thing: string): string {
  return `${n} ${thing}${n === 1 ? "" : "s"}`;
}

function showActivity(log: EventLog, step: Step, activity: Activity): void {
  switch (activity.kind) {
    case "search":
      log.add(step, { kind: "search", query: activity.query });
      break;
    case "searched":
      log.add(step, {
        kind: "searched",
        query: activity.query,
        hits: activity.hits.length,
        problem: activity.problem,
      });
      break;
    case "page":
      log.add(step, {
        kind: "page",
        url: activity.page.url,
        title: activity.page.title,
        ok: true,
        problem: null,
      });
      break;
    case "page_failed":
      log.add(step, {
        kind: "page",
        url: activity.url,
        title: null,
        ok: false,
        problem: activity.problem,
      });
      break;
  }
}
